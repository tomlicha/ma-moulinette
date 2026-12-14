import { describe, expect, it } from 'vitest';
import type { Recording, Sample } from '../infra/export/recorder';
import { RunCalibrator } from './run-calibrator';

/** Une course de `km` km, à 3 m/s, un échantillon par seconde. */
function course(km: number): Recording {
  const n = Math.round((km * 1000) / 3);
  const samples: Sample[] = Array.from({ length: n }, (_, i) => ({ t: i * 1000, speedMs: 3, distanceM: i * 3 }));
  return { sport: 'run', startMs: 0, endMs: n * 1000, elapsedS: n, timerS: n, samples, pauses: [] };
}

function setup(km: number, profile = 1) {
  const rec = course(km);
  const saved: { value?: number } = {};
  const journal: unknown[][] = [];
  const logs: string[] = [];
  let profileFactor = profile;
  const calibrator = new RunCalibrator({
    settings: { runCalibration: () => profileFactor, save: (_, v) => void ((profileFactor = v ?? 1), (saved.value = v)) },
    journal: { record: (...a) => void journal.push(a) },
    recording: {
      current: () => rec,
      scaleDistance: (r) => rec.samples.forEach((s) => ((s.distanceM! *= r), (s.speedMs! *= r))),
    },
    log: (l) => logs.push(l),
  });
  const distanceM = () => Math.max(...rec.samples.map((s) => s.distanceM!));
  return { calibrator, rec, saved, journal, logs, distanceM, factor: () => profileFactor };
}

describe('RunCalibrator', () => {
  it('une piste de 5 km comptée 5,2 km : la course est ramenée à 5 km et le coefficient va dans le profil', () => {
    const t = setup(5.2);
    const before = t.distanceM();
    const out = t.calibrator.apply(5);
    expect(out).toMatchObject({ ok: true });
    if (!out.ok) return;
    expect(out.factor).toBeCloseTo(5000 / before, 3);
    expect(t.distanceM()).toBeCloseTo(5000, -1);
    expect(t.rec.samples[1]!.speedMs).toBeCloseTo(3 * out.ratio, 6);
    expect(t.saved.value).toBe(out.factor);
    expect(t.journal).toEqual([['setting', 'run-calibration', out.factor]]);
    expect(t.logs).toHaveLength(1);
  });

  it('le coefficient du profil se compose : la distance enregistrée en portait déjà un', () => {
    const t = setup(5.2, 0.95);
    const out = t.calibrator.apply(5);
    if (!out.ok) throw new Error('refusé');
    expect(out.factor).toBeCloseTo(0.95 * out.ratio, 3);
  });

  it('étalonner deux fois avec la même distance ne change plus rien', () => {
    const t = setup(5.2);
    const first = t.calibrator.apply(5);
    const second = t.calibrator.apply(5);
    if (!first.ok || !second.ok) throw new Error('refusé');
    expect(second.ratio).toBe(1);
    expect(second.factor).toBe(first.factor);
  });

  it('refuse sous 200 m, au-delà de 20 % d’écart, ou sans course : rien n’est gardé', () => {
    const t = setup(5);
    expect(t.calibrator.apply(0.1)).toMatchObject({ ok: false });
    expect(t.calibrator.apply(7)).toMatchObject({ ok: false, message: expect.stringContaining('20 %') });
    expect(setup(0.1).calibrator.apply(0.1)).toMatchObject({ ok: false });
    expect(t.saved.value).toBeUndefined();
    expect(t.journal).toEqual([]);
    expect(t.distanceM()).toBeCloseTo(5000, -1);
  });

  it('refuse un coefficient cumulé hors des ±20 % du profil', () => {
    const t = setup(5, 1.15);
    expect(t.calibrator.apply(5.5)).toMatchObject({ ok: false });
    expect(t.saved.value).toBeUndefined();
  });
});
