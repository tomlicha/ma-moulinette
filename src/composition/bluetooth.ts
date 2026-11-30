import { BluetoothStatus } from '../app/bluetooth-status';
import { ConnectionReporter } from '../app/connection-reporter';
import { DropDiagnostics } from '../app/drop-diagnostics';
import { PowerLossDiagnostics } from '../app/power-loss-diagnostics';
import { bluetoothGuide } from '../infra/sensors/ble/bluetooth-problem';
import { browserUa } from '../infra/sensors/ble/bluetooth-support';
import { hasExtensionBluetooth } from '../infra/sensors/ble/safari-extension';
import { BluetoothAlertView } from '../ui/devices/bluetooth-alert-view';
import type { Wiring } from './wiring';

/** Bluetooth utilisable ou non (modale de l'écran Appareils), le rapport envoyé à l'issue de chaque connexion, et ce qui se passait à une coupure ou quand la puissance se perd. */
export function composeBluetooth(w: Wiring): void {
  // Lu à chaque appel : la coquille native et les tests posent leur `navigator.bluetooth` avant la composition.
  const radio = () => (navigator as Navigator & { bluetooth?: Partial<Bluetooth> }).bluetooth;
  const status = new BluetoothStatus(async () => radio()?.getAvailability?.());
  const view = new BluetoothAlertView(() => void status.check());
  status.on('changed', (problem) => {
    view.show(problem && bluetoothGuide(problem, browserUa()));
    // Niveau explicite : un réglage du coureur n'est pas une panne de l'application.
    w.log(`Bluetooth du navigateur : ${problem === 'off' ? 'pas de radio utilisable' : problem === 'blocked' ? 'interdit' : 'disponible'}`, 'info');
  });

  if (hasExtensionBluetooth(navigator)) w.log('Bluetooth ajouté par une extension Safari (beacio)', 'info');

  const recheck = () => void status.check();
  radio()?.addEventListener?.('availabilitychanged', recheck);
  addEventListener('focus', recheck); // retour des réglages du système
  // La modale n'a sa place que sur l'écran Appareils. Au tour suivant : le routeur (composé après) a alors changé d'écran.
  const follow = () => setTimeout(() => view.onScreen(w.router.current() === 'appareils'));
  addEventListener('hashchange', () => {
    follow();
    recheck();
  });
  follow();
  recheck();

  // À la coupure du trainer, une ligne du journal dit ce qui se passait ; elle part avec le rapport de la reconnexion.
  const drops = new DropDiagnostics({
    now: () => performance.now(),
    lastCommand: () => w.hub.lastCommand,
    hidden: () => document.visibilityState === 'hidden',
    heartRate: () => w.devices.states.hr,
    log: w.log,
  });
  w.hub.on('measurement', (m) => drops.measurement(m));
  w.trainerCtl.on('state', (state) => drops.trainerState(state));

  // Trainer connecté mais puissance nulle en pédalant, ou muette en sortie : le journal le signale avec les trames brutes.
  const losses = new PowerLossDiagnostics({
    now: () => performance.now(),
    trainerConnected: () => w.devices.states.trainer === 'connected',
    riding: () => w.rideSession.active && !w.rideSession.paused,
    lastCommand: () => w.hub.lastCommand,
    hidden: () => document.visibilityState === 'hidden',
    log: w.log,
    report: (why) => void w.telemetry.flush(why),
  });
  w.hub.on('raw', (label, data) => losses.frame(label, data));
  w.hub.on('measurement', (m) => losses.measurement(m));
  w.trainerCtl.on('state', () => losses.reset());
  setInterval(() => losses.check(), 1000);

  const reporter = new ConnectionReporter((why) => w.telemetry.flush(why));
  w.trainerCtl.on('state', (state, detail) => {
    reporter.observe('trainer', state, detail);
    // Le trainer simulé n'a pas de radio : sa réussite ne dit rien du Bluetooth.
    if (state === 'connected' && w.trainerCtl.device && 'deviceId' in w.trainerCtl.device) status.connected();
    if (state === 'error' && detail) status.connectionFailed(detail);
  });
  w.devices.on('heartRateState', (state, detail) => {
    reporter.observe('hr', state, detail);
    if (state === 'connected') status.connected();
    if (state === 'error' && detail) status.connectionFailed(detail);
  });
}
