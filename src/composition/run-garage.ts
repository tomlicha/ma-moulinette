import { decimalMark, tr } from '../shared/i18n/tr';
import { FootpodCalibration } from '../app/footpod-calibration';
import { RunSensors } from '../infra/sensors/run-sensors';
import { createFootpodCalibrationDialog } from '../ui/devices/footpod-calibration-view';
import { byId as $ } from '../ui/shared/dom';
import type { Wiring } from './wiring';

export * from '../infra/sensors/run-kit';
export { attachBelt } from '../ui/ride/belt-view';

/**
 * La course à pied du garage, chargée à part avec les pilotes de ses appareils (composition/devices.ts) : le lancement,
 * celui du vélo, ne la paie pas. La fusion des mesures y reçoit l'étalonnage du capteur de foulée.
 */
export function createRunSensors(w: Wiring): RunSensors {
  const sensors = new RunSensors(undefined, () => w.settings.runCalibration());
  calibrate(w, sensors);
  return sensors;
}

/** L'étalonnage du capteur de foulée : son facteur appliqué à la fusion, son lien sur l'affiche du capteur, sa fenêtre. */
function calibrate(w: Wiring, sensors: RunSensors): void {
  const calibration = new FootpodCalibration({
    getItem: (k) => localStorage.getItem(k),
    setItem: (k, v) => localStorage.setItem(k, v),
    removeItem: (k) => localStorage.removeItem(k),
  });
  const button = $<HTMLButtonElement>('calibrate-footpod');
  const footpod = () => (w.devices.states.footpod === 'connected' ? w.devices.runDevice('footpod')?.name : w.devices.known('footpod')?.name);

  function apply() {
    const name = footpod();
    const factor = calibration.of(name);
    sensors.setCalibration(factor);
    button.hidden = name === undefined;
    button.textContent = factor === 1 ? tr('Étalonner') : tr('Étalonné × {n}', { n: decimalMark(factor.toFixed(3)) });
  }

  const dialog = createFootpodCalibrationDialog((name, factor) => {
    calibration.set(name, factor);
    w.log(`capteur de foulée « ${name} » : coefficient ${factor}`);
    apply();
  });
  button.addEventListener('click', () => {
    const name = footpod();
    if (name !== undefined) dialog.open(name, calibration.of(name));
  });
  w.devices.on('changed', apply);
  apply();
}
