import { DeviceManager } from '../app/device-manager';
import { LaunchReporter } from '../app/launch-reporter';
import { WardrobeKeeper } from '../app/wardrobe-keeper';
import { DeviceRegistry } from '../infra/sensors/device-registry';
import { DevicesView } from '../ui/devices/devices-view';
import { PROTOCOL_LABEL } from '../infra/sensors/protocols/trainer-profiles';
import { SimulatedTrainer } from '../infra/sensors/simulator';
import type { RunSensors } from '../infra/sensors/run-sensors';
import { footpodChips, treadmillChips } from '../ui/devices/garage-model';
import { browserUa, noBluetoothHint, noBluetoothStatus } from '../infra/sensors/ble/bluetooth-support';
import { createDeviceChips } from '../ui/home/home-devices-chips';
import { isNativeShell } from '../infra/native/shell';
import portraitFallback from '../assets/rider-portrait.jpg';
import { webBluetoothAvailable } from '../infra/sensors/ble/gatt-device';
import { byId as $ } from '../ui/shared/dom';
import { figureOf } from '../domain/progress/wardrobe/saved';
import type { Wiring } from './wiring';

export function composeDevices(w: Wiring): void {
  w.renderDevices = renderDevices;

  /**
   * La course à pied, chargée à part (\`run-garage.ts\`) : le lancement du vélo ne la paie pas (budget du lancement). Ses
   * pilotes et la fusion de leurs mesures (\`RunSensors\`, que la session de course lira) n'existent qu'à la demande.
   */
  let runKit: Promise<typeof import('./run-garage')> | undefined;
  const loadRunKit = () => (runKit ??= import('./run-garage'));
  let runSensors: Promise<RunSensors> | undefined;
  w.runSensors = () => (runSensors ??= loadRunKit().then((kit) => kit.createRunSensors(w)));
  // Un appareil de course n'existe qu'une fois le module chargé : la fusion est alors prête, l'attente ne dure qu'une
  // micro-tâche, avant la moindre mesure.
  const attachLater = (attach: (s: RunSensors) => void) => void w.runSensors().then(attach);

  /** Le capteur de cadence, facultatif, chargé à part (`cadence.ts`) : le lancement ne le paie pas. */
  const registry = new DeviceRegistry();
  let cadence: { render(): void } | undefined;
  let cadenceLoading: Promise<import('./cadence').Cadence> | undefined;
  const loadCadence = () => (cadenceLoading ??= import('./cadence').then((m) => (cadence = m.createCadence(w, registry))));

  /** Les appareils : trainer, ceinture cardio, tapis et capteur de foulée, ceux qu'on connaît, leur reconnexion au lancement. */
  const devices = new DeviceManager({
    hub: w.hub,
    trainer: w.trainerCtl,
    registry,
    recallCadence: (device) => void loadCadence().then((c) => c.recall(device)),
    log: w.log,
    createBleTrainer: w.newBleTrainer,
    runSensors: {
      attachTreadmill: (d) => attachLater((s) => s.attachTreadmill(d)),
      attachFootpod: (d) => attachLater((s) => s.attachFootpod(d)),
    },
    createRunDevice: async (role) => {
      const kit = await loadRunKit();
      return role === 'treadmill' ? new kit.Treadmill() : new kit.Footpod();
    },
  });
  w.devices = devices;
  w.runDeviceConnected = () => devices.states.treadmill === 'connected' || devices.states.footpod === 'connected';
  // Remplacée par composition/run.ts ; d'ici là, aucune course n'est en cours.
  w.runActive = () => false;

  // Les zones cardiaques importées : chargées au premier « Zones », ou au lancement si le coureur en a.
  let heartRate: ReturnType<Wiring['heartRate']> | undefined;
  w.heartRate = () => (heartRate ??= import('./heart-rate').then((m) => m.createHeartRate(w)));
  $('hr-zones').addEventListener('click', () => void w.heartRate().then((h) => h.open()));
  if (w.prefs.getItem('mamoulinette.hrZones')) void w.heartRate();

  // Sur l'accueil, des pastilles disent l'état des appareils (home-devices-chips.ts).
  const statusDisplays = [createDeviceChips()];

  const riderAvatars = [$<HTMLImageElement>('rider-avatar'), $<HTMLImageElement>('home-rider-avatar')];
  const setAvatar = (url: string) => riderAvatars.forEach((a) => (a.src = url));

  setAvatar(portraitFallback);

  let portraits = 0;
  w.dressPortrait = (kits) => {
    const mine = ++portraits;
    void w.garageGate.opened // le garage d'abord
      .then(() => import('../render/riders/rider-portrait'))
      // Le sport se lit ici, une fois le garage prêt : le portrait montre le cycliste ou le coureur à pied, dans sa tenue.
      .then((m) => m.riderPortrait(512, kits, w.devicesView.sport, w.wardrobe ? figureOf(w.wardrobe.current()) : 'm'))
      .then((url) => mine === portraits && setAvatar(url))
      .catch(() => {}); // l'image de repli reste affichée
  };
  // Avec un vestiaire gardé, c'est lui qui demande le portrait, dans sa tenue (composition/wardrobe.ts).
  if (!w.prefs.getItem(WardrobeKeeper.KEY)) w.dressPortrait();

  /** Les affiches de l'écran Appareils (devices-view.ts) : elles demandent, composition/ relie aux contrôleurs.
   *  Le trainer simulé : en développement, sur les aperçus de branche et sur les comptes de développement. */
  const devicesView = new DevicesView(statusDisplays, {
    connectTrainer: (useKnown) => void devices.connectTrainer(useKnown ? devices.known('trainer')?.name : undefined),
    connectSimulator: () => void w.trainerCtl.connect(new SimulatedTrainer()),
    disconnectTrainer: () => w.trainerCtl.disconnect(),
    connectHeartRate: (useKnown) => void devices.connectHeartRate(useKnown ? devices.known('hr')?.name : undefined),
    disconnectHeartRate: () => devices.disconnectHeartRate(),
    forget: (role) => devices.forget(role),
    protocolChanged: (protocol) => {
      w.settings.saveTrainerProtocol(protocol);
      w.log(`protocole de pilotage : ${protocol ? PROTOCOL_LABEL[protocol] : 'automatique'}, appliqué à la prochaine connexion`);
    },
    connectRun: (role, useKnown) => void devices.connectRun(role, useKnown ? devices.known(role)?.name : undefined),
    connectSimulatedTreadmill: () =>
      void loadRunKit().then((kit) => {
        const sim = new kit.SimulatedTreadmill();
        // Les scénarios de bout en bout règlent la vitesse de la bande (développement seulement).
        if (import.meta.env.DEV) (globalThis as { __moulinetteTreadmill?: typeof sim }).__moulinetteTreadmill = sim;
        devices.attachRun('treadmill', sim);
        kit.attachBelt(sim); // le menu de la sortie en règle la vitesse
      }),
    disconnectRun: (role) => devices.disconnectRun(role),
    sportChanged: (sport) => {
      w.settings.saveSport(sport);
      if (sport === 'run') void w.runSensors();
      w.applyFigure(); // la vue montre le coureur ou le cycliste
      w.dressSport(); // le garage et le portrait aussi, dans la tenue de ce sport
      w.refreshRideBlock(); // « Rouler » attend le tapis ou le trainer
    },
  });
  w.devicesView = devicesView;

  void w.garageGate.opened.then(loadCadence); // le garage d'abord

  devicesView.setForcedProtocol(w.settings.trainerProtocol());
  devicesView.setSport(w.settings.sport());

  function renderDevices() {
    // Le garage montre la course : ses pilotes se chargent maintenant, le clic sur « Chercher » les trouvera prêts.
    if (devicesView.sport === 'run') void w.runSensors();
    const states = devices.states;
    devicesView.render({
      trainer: {
        state: states.trainer,
        name: w.trainerCtl.name,
        known: devices.known('trainer'),
        waiting: devices.trainerWaiting,
        capabilities: w.trainerCtl.capabilities,
      },
      hr: {
        state: states.hr,
        name: devices.heartRate?.name,
        known: devices.known('hr'),
        waiting: devices.heartRateWaiting,
        relayed: devices.heartRateRelayed,
      },
      treadmill: {
        state: states.treadmill,
        name: devices.runDevice('treadmill')?.name,
        known: devices.known('treadmill'),
        waiting: devices.runWaiting('treadmill'),
        chips: states.treadmill === 'connected' ? treadmillChips(devices.runDevice('treadmill')?.capabilities) : [],
      },
      footpod: {
        state: states.footpod,
        name: devices.runDevice('footpod')?.name,
        known: devices.known('footpod'),
        waiting: devices.runWaiting('footpod'),
        chips: states.footpod === 'connected' ? footpodChips(devices.runDevice('footpod')?.hasPower) : [],
      },
      bluetooth: { available: webBluetoothAvailable(), hint: noBluetoothHint(browserUa()) },
    });
    cadence?.render();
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
  const launch = new LaunchReporter(w.prefs, (why) => w.telemetry.flush(why));
  const reportLaunch = (why: string) => launch.report(why);
  devices.on('recall', (status) => {
    if (status.kind === 'unavailable' || status.kind === 'failed' || status.kind === 'permissions-lost') reportLaunch(`launch-${status.kind}`);
    if (status.kind === 'reconnecting') setTimeout(() => reportLaunch('launch-timeout'), 45_000);
  });
  devices.on('launchSettled', () => reportLaunch('launch-settled'));

  devicesView.showSupport(webBluetoothAvailable() ? (isNativeShell() ? 'Bluetooth disponible.' : 'Web Bluetooth disponible.') : noBluetoothStatus(browserUa()));
}
