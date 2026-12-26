import { CadenceLink } from '../app/cadence-link';
import { DeviceRegistry, recallDevices } from '../infra/sensors/device-registry';
import { browserUa, noBluetoothHint } from '../infra/sensors/ble/bluetooth-support';
import { webBluetoothAvailable } from '../infra/sensors/ble/gatt-device';
import { SimulatedCadenceSensor } from '../infra/sensors/simulated-cadence-sensor';
import { CadenceView } from '../ui/devices/cadence-view';
import type { Wiring } from './wiring';

/** Le capteur de cadence, chargé à part (composition/devices.ts) : son lien, sa ligne sur l'affiche du trainer et sa fenêtre. */
export function createCadence(w: Wiring): void {
  const registry = new DeviceRegistry();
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
  // Un changement de compte peut proposer le simulateur : il redessine les appareils, la fenêtre avec eux.
  const renderDevices = w.renderDevices;
  w.renderDevices = () => {
    renderDevices();
    render();
  };
  render();

  // Le capteur connu est retrouvé sans clic, et attendu tant qu'il dort.
  const known = link.known;
  if (known) {
    void recallDevices([known]).then(
      (found) => {
        const device = found.get('cadence');
        if (device) link.recall(device);
      },
      (e: unknown) => w.log(`capteur de cadence : autorisation illisible (${e instanceof Error ? e.message : e})`),
    );
  }
}
