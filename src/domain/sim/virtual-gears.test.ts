import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDER, G } from './physics';
import {
  REFERENCE_CADENCE_RPM,
  START_GEAR,
  VIRTUAL_GEARS,
  WHEEL_CIRC_M,
  cadenceAt,
  clampGear,
  gearPowerW,
  gearedGradePct,
  realRatio,
  trainerModelFor,
  type GearedGradeInput,
} from './virtual-gears';

const trainer = trainerModelFor(DEFAULT_RIDER);
const base = (o: Partial<GearedGradeInput>): GearedGradeInput => ({
  gradePct: 0,
  speedMs: 8,
  gear: START_GEAR,
  ftpW: 200,
  realRatio: 34 / 14,
  rider: DEFAULT_RIDER,
  trainer,
  ...o,
});

/** Force que le trainer oppose pour la pente reçue, à la vitesse de son volant : son calcul, pas le nôtre. */
function trainerForce(gradePct: number, flywheelMs: number) {
  const theta = Math.atan(gradePct / 100);
  return DEFAULT_RIDER.massKg * G * (trainer.crr + Math.sin(theta)) + 0.5 * trainer.cw * flywheelMs * flywheelMs;
}

describe('vitesses virtuelles', () => {
  it('24 braquets croissants, de 0,75 à 5,49', () => {
    expect(VIRTUAL_GEARS).toHaveLength(24);
    expect(VIRTUAL_GEARS[0]).toBe(0.75);
    expect(VIRTUAL_GEARS.at(-1)).toBe(5.49);
    for (let i = 1; i < VIRTUAL_GEARS.length; i++) expect(VIRTUAL_GEARS[i]!).toBeGreaterThan(VIRTUAL_GEARS[i - 1]!);
  });

  it('braquet réel et butées', () => {
    expect(realRatio(34)).toBeCloseTo(2.4286, 4);
    expect(clampGear(-3)).toBe(0);
    expect(clampGear(99)).toBe(23);
  });

  it('l’échelle va de 35 % à 160 % de la FTP, avec le même écart en proportion d’un cran à l’autre', () => {
    expect(gearPowerW(1, 200)).toBeCloseTo(70, 6);
    expect(gearPowerW(24, 200)).toBeCloseTo(320, 6);
    expect(Math.round(gearPowerW(START_GEAR, 150))).toBe(109);
    expect(gearPowerW(1, 150)).toBeGreaterThan(50);
    expect(gearPowerW(17, 150)).toBeGreaterThan(150);
    const step = gearPowerW(2, 200) / gearPowerW(1, 200);
    for (let g = 2; g <= 24; g++) expect(gearPowerW(g, 200) / gearPowerW(g - 1, 200)).toBeCloseTo(step, 9);
  });

  it('sur le plat à la cadence de référence, le trainer demande la puissance de la vitesse, quel que soit le plateau', () => {
    for (const ring of [34, 52]) {
      for (const gear of [1, 12, 20, 24]) {
        const real = realRatio(ring);
        const flywheelMs = (REFERENCE_CADENCE_RPM / 60) * real * WHEEL_CIRC_M;
        const sent = gearedGradePct(base({ gear, realRatio: real, cadenceRpm: REFERENCE_CADENCE_RPM }));
        expect(trainerForce(sent, flywheelMs) * flywheelMs).toBeCloseTo(gearPowerW(gear, 200), 0);
      }
    }
  });

  it('la puissance monte avec la cadence', () => {
    const power = (cadenceRpm: number) => {
      const flywheelMs = (cadenceRpm / 60) * realRatio(34) * WHEEL_CIRC_M;
      return trainerForce(gearedGradePct(base({ cadenceRpm })), flywheelMs) * flywheelMs;
    };
    expect(power(95) / power(85)).toBeCloseTo(95 / 85, 2);
  });

  it('la côte s’ajoute, d’autant moins que la vitesse est petite', () => {
    const added = (gear: number) => gearedGradePct(base({ gear, gradePct: 6, cadenceRpm: 85 })) - gearedGradePct(base({ gear, cadenceRpm: 85 }));
    expect(added(1)).toBeGreaterThan(0);
    expect(added(12)).toBeCloseTo(6, 0);
    expect(added(1)).toBeLessThan(added(12) / 2);
    expect(added(24)).toBeGreaterThan(added(12));
  });

  it('monter une vitesse durcit, en descendre une adoucit, en côte comme en descente', () => {
    for (const gradePct of [-2, 0, 8]) {
      const at = (gear: number) => gearedGradePct(base({ gear, gradePct, cadenceRpm: 85 }));
      expect(at(13)).toBeGreaterThan(at(12));
      expect(at(11)).toBeLessThan(at(12));
    }
  });

  it('sans cadence exploitable, la vitesse du volant vient de la vitesse simulée', () => {
    const o = base({ gradePct: 3, speedMs: 7, gear: 15 });
    const derived = cadenceAt(7, VIRTUAL_GEARS[14]!);
    expect(gearedGradePct({ ...o, cadenceRpm: 0 })).toBeCloseTo(gearedGradePct({ ...o, cadenceRpm: derived }), 6);
    expect(gearedGradePct(o)).toBeCloseTo(gearedGradePct({ ...o, cadenceRpm: derived }), 6);
  });

  it('reste borné dans les cas extrêmes', () => {
    const g = gearedGradePct(base({ gradePct: 25, speedMs: 20, gear: 24, ftpW: 600, realRatio: realRatio(22), cadenceRpm: 30 }));
    expect(Number.isFinite(g)).toBe(true);
    expect(Math.abs(g)).toBeLessThanOrEqual(100);
  });
});
