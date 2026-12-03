import { describe, expect, it } from 'vitest';
import { formatPace, paceFromSpeed, parsePace, speedFromPace } from './pace';
import { FLAT_RUNNING_COST, gradeAdjustedSpeed, metabolicPowerW, runningCost, runningPowerW, walkingCost } from './energetics';
import { estimatedCadence, nextGait, stepLength } from './stride';
import { paceZoneOf, paceZoneRanges } from './pace-zones';
import { calibratedSpeed, calibrationFactor, calibrationFromPaces } from './calibration';
import { DEFAULT_RUNNER, normalizeRunner, thresholdSpeed } from './runner-params';

describe('allure', () => {
  it('convertit vitesse et allure', () => {
    expect(paceFromSpeed(1000 / 300)).toBeCloseTo(300, 9);
    expect(speedFromPace(240)).toBeCloseTo(4.1667, 4);
    expect(paceFromSpeed(0)).toBeUndefined();
    expect(paceFromSpeed(0.2)).toBeUndefined();
    expect(paceFromSpeed(NaN)).toBeUndefined();
    expect(speedFromPace(0)).toBe(0);
  });

  it('s’écrit en minutes et secondes, retenue comprise', () => {
    expect(formatPace(275)).toBe('4:35');
    expect(formatPace(299.6)).toBe('5:00');
    expect(formatPace(65)).toBe('1:05');
    expect(formatPace(600)).toBe('10:00');
  });

  it('se lit comme on l’écrit', () => {
    expect(parsePace('4:35')).toBe(275);
    expect(parsePace("4'35")).toBe(275);
    expect(parsePace('4.35')).toBe(275);
    expect(parsePace(' 5 ')).toBe(300);
    expect(parsePace('4:35/km')).toBe(275);
    expect(parsePace('4:75')).toBeUndefined();
    expect(parsePace('rapide')).toBeUndefined();
    expect(parsePace('0:00')).toBeUndefined();
  });
});

describe('coût énergétique (Minetti 2002)', () => {
  it('vaut 3,6 J/kg/m en courant à plat, 2,5 en marchant', () => {
    expect(runningCost(0)).toBeCloseTo(3.6, 9);
    expect(walkingCost(0)).toBeCloseTo(2.5, 9);
  });

  it('monter coûte plus, descendre un peu moins, jusqu’à un minimum vers −20 %', () => {
    expect(runningCost(10)).toBeGreaterThan(runningCost(5));
    expect(runningCost(5)).toBeGreaterThan(FLAT_RUNNING_COST);
    expect(runningCost(-10)).toBeLessThan(FLAT_RUNNING_COST);
    expect(runningCost(-20)).toBeLessThan(runningCost(-10));
    expect(runningCost(-40)).toBeGreaterThan(runningCost(-20));
  });

  it('borne la pente aux mesures de l’étude', () => {
    expect(runningCost(80)).toBe(runningCost(45));
    expect(runningCost(NaN)).toBe(runningCost(0));
  });

  it('donne la puissance : nulle à l’arrêt, 280 W pour 70 kg à 4 m/s à plat', () => {
    expect(metabolicPowerW(3, 0, 70, 'stand')).toBe(0);
    expect(metabolicPowerW(3, 0, 70, 'run')).toBeCloseTo(756, 6);
    expect(runningPowerW(4, 0, 70, 'run')).toBeCloseTo(280, 6);
    expect(runningPowerW(4, 5, 70, 'run')).toBeGreaterThan(280);
  });

  it('ajuste l’allure à la pente : la côte vaut une allure plus rapide à plat', () => {
    expect(gradeAdjustedSpeed(3, 0)).toBeCloseTo(3, 9);
    expect(gradeAdjustedSpeed(3, 5)).toBeGreaterThan(3.8);
    expect(gradeAdjustedSpeed(3, 5)).toBeLessThan(4);
    expect(gradeAdjustedSpeed(3, -5)).toBeLessThan(3);
  });
});

describe('foulée', () => {
  it('passe à la course vers 7,7 km/h et revient à la marche vers 6,8 km/h (1,75 m)', () => {
    expect(nextGait('walk', 2.0, 1.75)).toBe('walk');
    expect(nextGait('walk', 2.2, 1.75)).toBe('run');
    expect(nextGait('run', 2.0, 1.75)).toBe('run');
    expect(nextGait('run', 1.85, 1.75)).toBe('walk');
    expect(nextGait('run', 0.1, 1.75)).toBe('stand');
    expect(nextGait('stand', 1, 1.75)).toBe('walk');
  });

  it('un grand coureur se met à courir plus tard', () => {
    expect(nextGait('walk', 2.2, 1.6)).toBe('run');
    expect(nextGait('walk', 2.2, 2.0)).toBe('walk');
  });

  it('estime une cadence plausible, plus basse pour un grand coureur', () => {
    expect(estimatedCadence(3.33, 'run', 1.75)).toBeCloseTo(170, 0);
    expect(estimatedCadence(5, 'run', 1.75)).toBeCloseTo(180, 0);
    expect(estimatedCadence(1.4, 'walk', 1.75)).toBeCloseTo(116, 0);
    expect(estimatedCadence(3.33, 'run', 1.95)).toBeLessThan(estimatedCadence(3.33, 'run', 1.75));
    expect(estimatedCadence(3, 'stand', 1.75)).toBe(0);
    expect(estimatedCadence(12, 'run', 1.75)).toBeLessThanOrEqual(210);
  });

  it('déduit la longueur de pas', () => {
    expect(stepLength(3, 180)).toBeCloseTo(1, 9);
    expect(stepLength(3, 0)).toBeUndefined();
    expect(stepLength(0, 170)).toBeUndefined();
  });
});

describe('zones d’allure', () => {
  it('rapporte la vitesse à celle du seuil', () => {
    expect(paceZoneOf(speedFromPace(300), 300)).toBe('z4');
    expect(paceZoneOf(speedFromPace(360), 300)).toBe('z2');
    expect(paceZoneOf(speedFromPace(420), 300)).toBe('z1');
    expect(paceZoneOf(speedFromPace(260), 300)).toBe('z6');
  });

  it('donne les bornes en allures, cohérentes avec paceZoneOf', () => {
    const ranges = paceZoneRanges(300);
    expect(ranges.map((r) => r.id)).toEqual(['z1', 'z2', 'z3', 'z4', 'z5', 'z6']);
    expect(ranges[0]!.slowestSPerKm).toBeUndefined();
    expect(ranges[5]!.fastestSPerKm).toBeUndefined();
    for (const r of ranges) {
      if (r.slowestSPerKm !== undefined) {
        expect(paceZoneOf(speedFromPace(r.slowestSPerKm), 300)).toBe(r.id);
        expect(paceZoneOf(speedFromPace(r.slowestSPerKm + 1), 300)).not.toBe(r.id);
      }
      if (r.fastestSPerKm !== undefined) expect(paceZoneOf(speedFromPace(r.fastestSPerKm), 300)).not.toBe(r.id);
    }
  });
});

describe('étalonnage du capteur de foulée', () => {
  it('corrige d’après une distance connue', () => {
    expect(calibrationFactor(400, 392)).toBeCloseTo(1.02, 3);
    expect(calibratedSpeed(3, 1.02)).toBeCloseTo(3.06, 9);
  });

  it('refuse une mesure trop courte ou invraisemblable', () => {
    expect(calibrationFactor(100, 98)).toBeUndefined();
    expect(calibrationFactor(400, 0)).toBeUndefined();
    expect(calibrationFactor(400, 250)).toBeUndefined();
    expect(calibratedSpeed(3, 2)).toBe(3);
    expect(calibratedSpeed(-1, 1)).toBe(0);
    expect(calibratedSpeed(NaN, 1)).toBe(0);
  });
});

describe('réglages du coureur', () => {
  it('a des valeurs par défaut sensées', () => {
    expect(thresholdSpeed(DEFAULT_RUNNER)).toBeCloseTo(3.333, 3);
  });

  it('ramène les saisies dans leurs bornes', () => {
    expect(normalizeRunner({ massKg: 500, heightM: 1.823, thresholdPaceSPerKm: 60 })).toEqual({ massKg: 200, heightM: 1.82, thresholdPaceSPerKm: 150 });
    expect(normalizeRunner({})).toEqual(DEFAULT_RUNNER);
    expect(normalizeRunner({ massKg: NaN, heightM: 0.5 })).toEqual({ ...DEFAULT_RUNNER, heightM: 1.2 });
  });
});

describe('étalonnage d’après deux allures', () => {
  it('un pod à 5:18 quand le tapis dit 5:00 compte 6 % de plus, correction en cours comprise', () => {
    expect(calibrationFromPaces(318, 300)).toBe(1.06);
    expect(calibrationFromPaces(300, 300, 1.06)).toBe(1.06);
    expect(calibrationFromPaces(306, 300, 1.04)).toBe(1.061);
  });

  it('écarte une allure vide ou un écart invraisemblable', () => {
    expect(calibrationFromPaces(0, 300)).toBeUndefined();
    expect(calibrationFromPaces(420, 300)).toBeUndefined();
  });
});
