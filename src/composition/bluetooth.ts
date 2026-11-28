import { BluetoothStatus } from '../app/bluetooth-status';
import { ConnectionReporter } from '../app/connection-reporter';
import { bluetoothGuide } from '../infra/sensors/ble/bluetooth-problem';
import { browserUa } from '../infra/sensors/ble/bluetooth-support';
import { BluetoothAlertView } from '../ui/devices/bluetooth-alert-view';
import type { Wiring } from './wiring';

/** Bluetooth utilisable ou non (panneau de l'écran Appareils), et le rapport envoyé à l'issue de chaque connexion. */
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
