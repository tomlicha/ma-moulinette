import { PowerMeterLink } from '../app/power-meter-link';
import { DeviceRegistry, recallDevices } from '../infra/sensors/device-registry';
import { browserUa, noBluetoothHint } from '../infra/sensors/ble/bluetooth-support';
import { webBluetoothAvailable } from '../infra/sensors/ble/gatt-device';
import { SimulatedPowerMeter } from '../infra/sensors/simulated-power-meter';
import { PowerMeterView } from '../ui/devices/power-meter-view';
import { meterCard } from '../ui/ride/meter-card-model';
import { MeterCardView } from '../ui/ride/meter-card-view';
import type { Wiring } from './wiring';

/** Le capteur de puissance, chargé à part (composition/devices.ts) : son lien, sa fenêtre, son étalonnage et la donnée « G / D » du HUD. */
export function createPowerMeter(w: Wiring): void {
  const registry = new DeviceRegistry();
  const link = new PowerMeterLink({ hub: w.hub, registry, prefs: w.prefs, log: w.log });
  const zero = () => void link.zero();
  const view = new PowerMeterView({
    connect: (useKnown) => void link.connect(useKnown ? link.known?.name : undefined),
    connectSimulator: () => link.attach(new SimulatedPowerMeter(() => w.readings.powerW())),
    disconnect: () => link.disconnect(),
    forget: () => link.forget(),
    setSide: (side) => link.setSide(side),
    zero,
  });
  const card = new MeterCardView({
    setSide: (side) => link.setSide(side),
    zero,
    later: () => (link.asksSide ? link.dismissSide() : link.dismissZero()),
  });
  w.balance = () => link.reading();

  function render(): void {
    view.render({
      trainer: w.devices.states.trainer === 'connected',
      state: link.state,
      waiting: link.waiting,
      name: link.name,
      known: link.known,
      watts: link.watts,
      sideSetting: link.sideSetting,
      needsSide: link.needsSide,
      noBalance: link.noBalance,
      canZero: link.canZero,
      zeroing: link.zeroing(),
      bluetooth: { available: webBluetoothAvailable(), hint: noBluetoothHint(browserUa()) },
      simulator: w.devicesView.simulator,
    });
    card.render(meterCard({ asksSide: link.asksSide, zeroing: link.zeroing() }));
  }

  link.on('changed', render);
  w.devices.on('changed', render);
  link.on('reading', (watts) => view.showWatts(watts));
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
        const device = found.get('power');
        if (device) link.recall(device);
      },
      (e: unknown) => w.log(`capteur de puissance : autorisation illisible (${e instanceof Error ? e.message : e})`),
    );
  }
}
