import { describe, expect, it } from 'vitest';
import { RunStartDetector, START_RUN_S, START_WALK_S, type StartSigns } from './start-detector';

const WALK: StartSigns = { speedMs: 1.2, cadenceSpm: 105, steps: true };
const JOG: StartSigns = { speedMs: 2.5, cadenceSpm: 165, steps: true };
const STILL: StartSigns = { speedMs: 0, steps: false };

/** Tient `signs` pendant `s` secondes, pas de 100 ms. */
function hold(detector: RunStartDetector, s: number, signs: StartSigns): boolean {
  let started = false;
  for (let i = 0; i < s * 10; i++) started = detector.update(0.1, signs);
  return started;
}

describe('RunStartDetector', () => {
  it('part après quelques secondes de course, puis ne revient pas en arrière', () => {
    const d = new RunStartDetector();
    expect(hold(d, START_RUN_S - 0.1, JOG)).toBe(false);
    expect(hold(d, 0.1, JOG)).toBe(true);
    expect(hold(d, 60, STILL)).toBe(true);
  });

  it('marcher chez soi, par petits trajets, ne fait rien partir', () => {
    const d = new RunStartDetector();
    for (let i = 0; i < 20; i++) {
      expect(hold(d, 30, WALK)).toBe(false);
      expect(hold(d, 2, STILL)).toBe(false);
    }
  });

  it('une marche rapide reste une marche : la cadence tranche', () => {
    expect(hold(new RunStartDetector(), 30, { speedMs: 1.9, cadenceSpm: 130 })).toBe(false);
  });

  it('quelques foulées coupées d’arrêts ne s’additionnent pas', () => {
    const d = new RunStartDetector();
    for (let i = 0; i < 10; i++) {
      expect(hold(d, START_RUN_S - 1, JOG)).toBe(false);
      expect(hold(d, 1, STILL)).toBe(false);
    }
  });

  it('une longue marche sans arrêt est une sortie : elle part', () => {
    const d = new RunStartDetector();
    expect(hold(d, START_WALK_S - 1, WALK)).toBe(false);
    expect(hold(d, 1, WALK)).toBe(true);
  });

  it('sans cadence (tapis seul), la vitesse de la bande juge', () => {
    expect(hold(new RunStartDetector(), 30, { speedMs: 1.2 })).toBe(false);
    expect(hold(new RunStartDetector(), START_RUN_S, { speedMs: 2.5 })).toBe(true);
  });

  it('la bande qui tourne sans pas mesuré ne compte jamais', () => {
    expect(hold(new RunStartDetector(), 2 * START_WALK_S, { speedMs: 3, steps: false })).toBe(false);
  });

  it('un long trou entre deux mesures ne vaut pas un départ', () => {
    expect(new RunStartDetector().update(600, JOG)).toBe(false);
  });
});
