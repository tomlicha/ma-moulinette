import { describe, expect, it } from 'vitest';
import type { Course, LiftState } from '../course/course';
import { DEMO_ROUTE } from '../course/route';
import { Run, MAX_RUN_SPEED_MS } from './run';
import { DEFAULT_RUNNER } from './runner-params';

/** Un parcours à pente constante, sans fin. */
const slope = (gradePct: number): Course => ({
  name: 'pente',
  gradeAt: () => gradePct,
  altitudeAt: (d) => (d * gradePct) / 100,
});

/** Tient `speedMs` pendant `seconds` secondes, par pas d'un dixième (la cadence de la sortie à vélo). */
function hold(run: Run, seconds: number, input: Parameters<Run['advance']>[1]) {
  let s = run.snapshot();
  for (let i = 0; i < seconds * 10; i++) s = run.advance(0.1, input);
  return s;
}

describe('Run : la bande impose la vitesse', () => {
  it('rejoint la vitesse mesurée sans à-coup, puis la tient', () => {
    const run = new Run(slope(0));
    const early = run.advance(0.5, { speedMs: 3 });
    expect(early.speedKmh / 3.6).toBeLessThan(3); // la bande ne passe pas de 0 à 10,8 km/h en une demi-seconde
    const s = hold(run, 10, { speedMs: 3 });
    expect(s.speedKmh).toBeCloseTo(10.8, 5);
    expect(s.paceSPerKm).toBeCloseTo(333.33, 1);
  });

  it('une côte du monde ne ralentit pas le coureur : la bande tourne à la même vitesse', () => {
    const flat = hold(new Run(slope(0)), 60, { speedMs: 3 });
    const climb = hold(new Run(slope(8)), 60, { speedMs: 3 });
    expect(climb.distanceM).toBeCloseTo(flat.distanceM, 6);
    expect(climb.gradePct).toBe(8);
  });

  it('parcourt la distance de la vitesse tenue (à l’élan près)', () => {
    const s = hold(new Run(slope(0)), 600, { speedMs: 3 });
    expect(s.distanceM).toBeGreaterThan(1795);
    expect(s.distanceM).toBeLessThan(1800);
    expect(s.elapsedS).toBeCloseTo(600, 6);
  });

  it('à l’arrêt de la bande, s’arrête en quelques secondes et n’a plus d’allure', () => {
    const run = new Run(slope(0));
    hold(run, 10, { speedMs: 4 });
    const s = hold(run, 3, { speedMs: 0 });
    expect(s.speedKmh).toBe(0);
    expect(s.paceSPerKm).toBeUndefined();
    expect(s.gait).toBe('stand');
    expect(s.cadenceSpm).toBe(0);
    expect(s.powerW).toBe(0);
  });

  it('écarte une mesure absurde (négative, illisible, au-delà de 43 km/h)', () => {
    expect(hold(new Run(slope(0)), 5, { speedMs: -2 }).speedKmh).toBe(0);
    expect(hold(new Run(slope(0)), 5, { speedMs: NaN }).speedKmh).toBe(0);
    expect(hold(new Run(slope(0)), 20, { speedMs: 30 }).speedKmh).toBeCloseTo(MAX_RUN_SPEED_MS * 3.6, 5);
  });

  it('ne dépend pas de la cadence d’appel', () => {
    const a = new Run(slope(0));
    const b = new Run(slope(0));
    for (let i = 0; i < 300; i++) a.advance(0.1, { speedMs: 3.5 });
    for (let i = 0; i < 1500; i++) b.advance(0.02, { speedMs: 3.5 });
    expect(a.snapshot().distanceM).toBeCloseTo(b.snapshot().distanceM, 9);
  });

  it('suit un vrai parcours : altitude et pente lues au fil de la distance', () => {
    const s = hold(new Run(DEMO_ROUTE), 120, { speedMs: 3 });
    expect(s.altitudeM).toBeCloseTo(DEMO_ROUTE.altitudeAt(s.distanceM), 6);
    expect(s.gradePct).toBeCloseTo(DEMO_ROUTE.gradeAt(s.distanceM), 6);
  });
});

describe('Run : la foulée', () => {
  it('marche lentement, court plus vite, avec une cadence estimée plausible', () => {
    const walk = hold(new Run(slope(0)), 10, { speedMs: 1.4 });
    expect(walk.gait).toBe('walk');
    expect(walk.cadenceSpm).toBeGreaterThan(100);
    expect(walk.cadenceSpm).toBeLessThan(130);
    expect(walk.cadenceEstimated).toBe(true);
    const run = hold(new Run(slope(0)), 10, { speedMs: 3.5 });
    expect(run.gait).toBe('run');
    expect(run.cadenceSpm).toBeGreaterThan(160);
    expect(run.cadenceSpm).toBeLessThan(185);
  });

  it('préfère la cadence mesurée et en déduit la longueur de pas', () => {
    const s = hold(new Run(slope(0)), 10, { speedMs: 3, cadenceSpm: 180 });
    expect(s.cadenceSpm).toBe(180);
    expect(s.cadenceEstimated).toBe(false);
    expect(s.stepLengthM).toBeCloseTo(1, 6);
  });

  it('la phase de foulée boucle un cycle tous les deux pas', () => {
    const run = new Run(slope(0));
    hold(run, 10, { speedMs: 3, cadenceSpm: 180 });
    const a = run.snapshot().gaitPhase;
    // 180 pas/min = 1,5 cycle par seconde : après 2 s, trois cycles entiers, même phase.
    const b = hold(run, 2, { speedMs: 3, cadenceSpm: 180 }).gaitPhase;
    expect(Math.abs(b - a) % 1).toBeLessThan(1e-6);
    expect(b).toBeGreaterThanOrEqual(0);
    expect(b).toBeLessThan(1);
  });
});

describe('Run : l’effort', () => {
  it('compte l’énergie dépensée : environ 1 kcal par kg et par km à plat', () => {
    const s = hold(new Run(slope(0)), 1000 / 3, { speedMs: 3 });
    const perKgKm = s.energyKcal / DEFAULT_RUNNER.massKg / (s.distanceM / 1000);
    expect(perKgKm).toBeGreaterThan(0.8);
    expect(perKgKm).toBeLessThan(1);
  });

  it('l’effort suit l’inclinaison de la bande, pas la pente du monde', () => {
    const worldClimb = hold(new Run(slope(8)), 60, { speedMs: 3 });
    const beltClimb = hold(new Run(slope(0)), 60, { speedMs: 3, inclinePct: 8 });
    const flat = hold(new Run(slope(0)), 60, { speedMs: 3 });
    expect(worldClimb.powerW).toBeCloseTo(flat.powerW, 6);
    expect(beltClimb.powerW).toBeGreaterThan(flat.powerW * 1.3);
    expect(beltClimb.energyKcal).toBeGreaterThan(flat.energyKcal);
    expect(beltClimb.gradeAdjustedPaceSPerKm!).toBeLessThan(beltClimb.paceSPerKm!);
    expect(flat.gradeAdjustedPaceSPerKm).toBeCloseTo(flat.paceSPerKm!, 6);
  });
});

describe('Run : ascenseur', () => {
  /** 50 m de plat, un ascenseur de 20 m de trajet en 40 s, puis du plat. */
  const lifted: Course = {
    name: 'ascenseur',
    gradeAt: () => 0,
    altitudeAt: () => 0,
    liftAt: (d): LiftState | undefined =>
      d >= 50 && d < 70
        ? { startM: 50, lengthM: 20, durationS: 40, progress: (d - 50) / 20, fromAltitudeM: 0, toAltitudeM: 300, altitudeM: 0, toName: 'Gare', name: 'Ascenseur' }
        : undefined,
  };

  it('avance au rythme de la cabine, quelle que soit l’allure', () => {
    for (const speedMs of [2, 5]) {
      const run = new Run(lifted);
      let inLift = 0;
      for (let t = 0; t < 1200; t++) if (run.advance(0.1, { speedMs }).liftProgress !== undefined) inLift++;
      expect(inLift / 10).toBeGreaterThan(39);
      expect(inLift / 10).toBeLessThan(41);
    }
  });
});
