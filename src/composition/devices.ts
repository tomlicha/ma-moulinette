import { DeviceManager } from '../app/device-manager';
import { simulatorAllowed } from '../domain/devices/simulator-access';
import { DeviceRegistry } from '../infra/sensors/device-registry';
import { DevicesView } from '../ui/devices/devices-view';
import { PROTOCOL_LABEL } from '../infra/sensors/protocols/trainer-profiles';
import { SimulatedTrainer } from '../infra/sensors/simulator';
import { browserUa, noBluetoothHint, noBluetoothStatus } from '../infra/sensors/ble/bluetooth-support';
import { createDeviceChips } from '../ui/home/home-devices-chips';
import { isNativeShell } from '../infra/native/shell';
import portraitFallback from '../assets/rider-portrait.jpg';
import { webBluetoothAvailable } from '../infra/sensors/ble/gatt-device';
import { byId as $ } from '../ui/shared/dom';
import type { Wiring } from './wiring';

export function composeDevices(w: Wiring): void {
  w.renderDevices = renderDevices;

  /** Les appareils : trainer et ceinture cardio, ceux qu'on connaît déjà, et leur reconnexion au lancement. */
  const devices = new DeviceManager({ hub: w.hub, trainer: w.trainerCtl, registry: new DeviceRegistry(), log: w.log, createBleTrainer: w.newBleTrainer });
  w.devices = devices;

  // Sur l'accueil, des pastilles disent l'état des appareils (home-devices-chips.ts).
  const statusDisplays = [createDeviceChips()];

  const riderAvatars = [$<HTMLImageElement>('rider-avatar'), $<HTMLImageElement>('home-rider-avatar')];
  const setAvatar = (url: string) => riderAvatars.forEach((a) => (a.src = url));

  setAvatar(portraitFallback);

  void import('../render/riders/rider-portrait')
    .then((m) => m.riderPortrait())
    .then(setAvatar)
    .catch(() => {});

   // l'image de repli reste affichée

  /** Les affiches de l'écran Appareils (devices-view.ts) : elles demandent, composition/ relie aux contrôleurs.
   *  Le trainer simulé : en développement (serveur de Vite, scénarios de bout en bout) et sur le compte du propriétaire. */
  const devicesView = new DevicesView(statusDisplays, {
    connectTrainer: (useKnown) => void devices.connectTrainer(useKnown ? devices.known('trainer')?.name : undefined),
    connectSimulator: () => void w.trainerCtl.connect(new SimulatedTrainer()),
    disconnectTrainer: () => w.trainerCtl.disconnect(),
    connectHeartRate: (useKnown) => devices.connectHeartRate(useKnown ? devices.known('hr')?.name : undefined),
    disconnectHeartRate: () => devices.disconnectHeartRate(),
    forget: (role) => devices.forget(role),
    protocolChanged: (protocol) => {
      w.settings.saveTrainerProtocol(protocol);
      w.log(`protocole de pilotage : ${protocol ? PROTOCOL_LABEL[protocol] : 'automatique'}, appliqué à la prochaine connexion`);
    },
  });
  w.devicesView = devicesView;
  devicesView.allowSimulator(simulatorAllowed(import.meta.env.DEV, undefined)); // le compte, connu plus tard, peut l'ajouter (account.ts)

  devicesView.setForcedProtocol(w.settings.trainerProtocol());

  function renderDevices() {
    const states = devices.states;
    devicesView.render({
      trainer: {
        state: states.trainer,
        name: w.trainerCtl.name,
        known: devices.known('trainer'),
        waiting: devices.trainerWaiting,
        capabilities: w.trainerCtl.capabilities,
      },
      hr: { state: states.hr, name: devices.heartRate?.name, known: devices.known('hr'), waiting: devices.heartRateWaiting },
      bluetooth: { available: webBluetoothAvailable(), hint: noBluetoothHint(browserUa()) },
    });
    w.rideMenu.setAlert(states.trainer !== 'connected');
  }

  devices.on('changed', renderDevices);

  devices.on('heartRateState', (s, d) => devicesView.showHeartRateState(s, d));

  /** Pendant la reconnexion du lancement : une fois les appareils connus reconnectés, on passe à la sortie sans attendre de clic. */
  devices.on('launchSettled', () => {
    if (w.router.current() !== 'appareils') return;
    w.log("appareils connus reconnectés : passage à l'accueil");
    setTimeout(() => w.router.current() === 'appareils' && w.router.go('accueil'), 800);
  });

  devices.on('recall', (status) => devicesView.showRecall(status));

  // L'issue de la reconnexion au lancement part en base même sans erreur : les utilisateurs n'envoient rien eux-mêmes.
  // Cas sans suite (API absente, autorisation perdue, échec) : tout de suite. Sinon, une fois les appareils reconnectés, ou après 45 s.
  let launchReported = false;
  const reportLaunch = (why: string) => {
    if (launchReported) return;
    launchReported = true;
    w.telemetry.flush(why);
  };
  devices.on('recall', (status) => {
    if (status.kind === 'unavailable' || status.kind === 'failed' || status.kind === 'permissions-lost') reportLaunch(`launch-${status.kind}`);
    if (status.kind === 'reconnecting') setTimeout(() => reportLaunch('launch-timeout'), 45_000);
  });
  devices.on('launchSettled', () => reportLaunch('launch-settled'));

  devicesView.showSupport(webBluetoothAvailable() ? (isNativeShell() ? 'Bluetooth disponible.' : 'Web Bluetooth disponible.') : noBluetoothStatus(browserUa()));
}
