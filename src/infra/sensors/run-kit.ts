/**
 * Les appareils de la course à pied, chargés à part (import dynamique) : le lancement, celui du vélo, ne les paie pas.
 * La composition charge ce module dès que le garage montre la course, avant le premier clic sur « Chercher ».
 */
export { Treadmill } from './treadmill';
export { Footpod } from './footpod';
export { SimulatedTreadmill } from './simulated-treadmill';
export { RunSensors } from './run-sensors';
