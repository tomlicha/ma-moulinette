import { CadenceLink } from '../app/cadence-link';
import type { DeviceRegistry } from '../infra/sensors/device-registry';
import { browserUa, noBluetoothHint } from '../infra/sensors/ble/bluetooth-support';
import { webBluetoothAvailable } from '../infra/sensors/ble/gatt-device';
import { SimulatedCadenceSensor } from '../infra/sensors/simulated-cadence-sensor';
import { CadenceView } from '../ui/devices/cadence-view';
import type { Wiring } from './wiring';

export interface Cadence {
  /** L'écran des appareils se redessine (état, Bluetooth, simulateur proposé). */
  render(): void;
  /** Le capteur connu, retrouvé au lancement. */
  recall(device: BluetoothDevice): void;
}

/** Le capteur de cadence, chargé à part (composition/devices.ts) : son lien, sa ligne sur l'affiche du trainer et sa fenêtre. */
export function createCadence(w: Wiring, registry: DeviceRegistry): Cadence {
  const link = new CadenceLink({ hub: w.hub, registry, log: w.log });
  const view = new CadenceView({
    connect: (useKnown) => void link.connect(useKnown ? link.known?.name : undefined),
    connectSimulator: () => link.attach(new SimulatedCadenceSensor()),
    disconnect: () => link.disconnect(),
    forget: () => link.forget(),
  });

  function render(): void {
    view.render({
      state: link.state,
      waiting: link.waiting,
      name: link.name,
      known: link.known,
      rpm: link.rpm,
      speedOnly: link.speedOnly,
      bluetooth: { available: webBluetoothAvailable(), hint: noBluetoothHint(browserUa()) },
      simulator: w.devicesView.simulator,
    });
  }

  link.on('changed', render);
  link.on('cadence', (rpm) => view.showRpm(rpm));
  render();
  return { render, recall: (device) => link.recall(device) };
}
