import { describe, expect, it } from 'vitest';
import type { Target, Workout } from '../workout/model';
import { BEHIND_CLEAR_M, Pack, PACK_ALONG_MS, packEffort, packTargets, type PackPlace, type PackRider } from './pack';

const r = (ids: number[], idle: number[] = []): PackRider[] => ids.map((id) => ({ id, idle: idle.includes(id) }));
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const rounded = (m: ReadonlyMap<number, PackPlace>) =>
  Object.fromEntries([...m].map(([id, p]) => [id, [Math.round(p.alongM * 10) / 10 + 0, Math.round(p.sideM * 10) / 10 + 0]]));
const overlaps = (m: ReadonlyMap<number, PackPlace>): string[] => {
  const out: string[] = [];
  const all = [...m];
  for (const [i, [a, p]] of all.entries()) {
    expect(p.sideM).toBeGreaterThanOrEqual(-1.3);
    expect(p.sideM).toBeLessThanOrEqual(1.2);
    for (const [b, q] of all.slice(i + 1)) if (Math.abs(p.alongM - q.alongM) < 1.8 && Math.abs(p.sideM - q.sideM) < 0.8 - 1e-9) out.push(`${a}/${b}`);
  }
  return out;
};

describe('packTargets', () => {
  it('relais : la tête s’écarte, redescend sur un côté et les autres remontent', () => {
    expect(rounded(packTargets(r([0, 1, 2, 3]), 0, 0.75))).toEqual({ 0: [0, 0.6], 1: [-2.6, 0.6], 2: [-2.6, -0.6], 3: [0, -0.6] });
    expect(rounded(packTargets(r([0, 1, 2, 3]), 30, 0.75))).toEqual({ 1: [0, 0.6], 2: [-2.6, 0.6], 3: [-2.6, -0.6], 0: [0, -0.6] });
  });

  it('selon le bloc : serré en récupération, en file à l’effort', () => {
    expect(rounded(packTargets(r([0, 1, 2, 3]), 0, 0.6))).toEqual({ 0: [0, 0.6], 1: [-2.2, 0.6], 2: [-2.2, -0.6], 3: [0, -0.6] });
    expect(rounded(packTargets(r([0, 1, 2, 3]), 0, 1))).toEqual({ 0: [0, 0], 1: [-3.2, 0], 2: [-6.4, 0], 3: [-9.6, 0] });
    expect(new Set([...packTargets(r(range(16)), 0, 1).values()].map((p) => p.sideM))).toEqual(new Set([0.6, -0.6]));
    expect(rounded(packTargets(r([0]), 45, 0.75))).toEqual({ 0: [0, 0] });
  });

  it('à deux : côte à côte et tranquilles en récupération, en relais dès qu’on appuie', () => {
    for (const t of [0, 30, 60]) expect(rounded(packTargets(r([0, 1]), t, 0.6))).toEqual({ 0: [0, 0.6], 1: [0, -0.6] });
    expect(rounded(packTargets(r([0, 1]), 0, 0.75))).toEqual({ 0: [0, 0], 1: [-2.6, 0] });
    expect(rounded(packTargets(r([0, 1]), 30, 0.75))).toEqual({ 1: [0, 0], 0: [-2.6, 0] });
  });

  it('arrêt : il glisse à l’arrière sans rebattre les autres', () => {
    const out = rounded(packTargets(r([0, 1, 2, 3], [1]), 0, 0.75));
    expect(out[1]).toEqual([-5.2, -1]);
    expect(out).toEqual({ 0: [0, 0.6], 2: [-2.6, 0.6], 3: [0, -0.6], 1: [-5.2, -1] });
  });

  it('tous arrêtés : une file stable, sans erreur', () => {
    const out = rounded(packTargets(r([0, 1, 2], [0, 1, 2]), 0, 0.75));
    expect(out).toEqual({ 0: [0, -1], 1: [-2.6, -1], 2: [-5.2, -1] });
  });

  it('pas de superposition, de 1 à 30 coureurs', () => {
    for (let n = 1; n <= 30; n++) {
      for (const t of [0, 30, 60]) for (const effort of [0.5, 0.75, 1]) expect(overlaps(packTargets(r(range(n)), t, effort))).toEqual([]);
    }
  });
});

describe('Pack', () => {
  const settle = (pack: Pack, riders: PackRider[], self: number, t: number, effort = 0.75) => pack.update(1000, riders, self, t, effort);

  it('même ordre pour tous : chacun voit les mêmes écarts le long de la route', () => {
    const riders = r([0, 1, 2, 3, 4]);
    const views = riders.map(({ id }) => {
      const pack = new Pack();
      pack.update(0.05, riders, id, 0, 0.75);
      let out = pack.update(0.05, riders, id, 31, 0.75);
      for (let i = 0; i < 20; i++) out = pack.update(0.05, riders, id, 31 + i * 0.05, 0.75);
      return out;
    });
    for (const v of views) {
      expect(v.get(1)!.alongM - v.get(3)!.alongM).toBeCloseTo(views[0]!.get(1)!.alongM - views[0]!.get(3)!.alongM);
    }
  });

  it('aucun saut : relais, départ, arrivée et arrêt se font en glissant', () => {
    const pack = new Pack();
    const dt = 0.05;
    let before: ReadonlyMap<number, PackPlace> = new Map();
    for (let i = 0; i < 1800; i++) {
      const t = i * dt;
      const riders = t < 25 ? r([0, 1, 2, 3]) : t < 50 ? r([0, 1, 3]) : t < 70 ? r([0, 1, 3, 4, 5]) : r([0, 1, 3, 4, 5], [3]);
      const now = pack.update(dt, riders, 0, t, t < 40 ? 0.75 : 1);
      for (const [id, p] of now) {
        const was = before.get(id);
        if (was) expect(Math.abs(p.alongM - was.alongM)).toBeLessThanOrEqual(2 * PACK_ALONG_MS * dt + 1e-9);
      }
      before = now;
    }
  });

  it('image figée : chacun arrive à sa place sans la dépasser', () => {
    const pack = new Pack();
    const riders = r([0, 1, 2, 3]);
    pack.update(0.05, riders, 0, 0, 1);
    const late = pack.update(30, riders, 0, 30, 1);
    const fresh = settle(new Pack(), riders, 0, 30, 1);
    expect(rounded(late)).toEqual(rounded(fresh));
  });

  it('en file, celui qui finit son relais redescend par la gauche', () => {
    const pack = new Pack();
    const riders = r([0, 1, 2, 3]);
    pack.update(0.05, riders, 2, 0, 1);
    const out = pack.update(0.05, riders, 2, 30, 1);
    expect(out.get(0)!.sideM).toBeCloseTo(1.2);
  });

  it('personne derrière moi dans l’axe, et personne l’un sur l’autre', () => {
    for (const n of [2, 3, 4, 5, 8, 16, 30]) {
      for (const effort of [0.6, 0.75, 1]) {
        for (const self of range(n)) {
          const pack = new Pack();
          for (const t of [0, 30, 60]) {
            const out = settle(pack, r(range(n)), self, t, effort);
            const mine = out.get(self)!;
            expect(mine.alongM).toBe(0);
            for (const [id, p] of out) if (id !== self && p.alongM < -0.5) expect(Math.abs(p.sideM - mine.sideM)).toBeGreaterThanOrEqual(BEHIND_CLEAR_M - 1e-9);
            expect(overlaps(out)).toEqual([]);
          }
        }
      }
    }
  });
});

describe('packEffort', () => {
  const step = (target: Target, durationS = 60) => ({ kind: 'steady' as const, durationS, target });
  const workout: Workout = {
    name: 'x',
    steps: [step({ kind: 'ftp', from: 0.7, to: 0.7 }), step({ kind: 'free' }), step({ kind: 'watts', from: 250, to: 250 })],
    messages: [],
    warnings: [],
  };

  it('lit la consigne du moment, en part de la FTP du groupe', () => {
    expect(packEffort(workout, 250, 10)).toBeCloseTo(0.7);
    expect(packEffort(workout, 250, -5)).toBeCloseTo(0.7);
    expect(packEffort(workout, 250, 70)).toBeCloseTo(0.6);
    expect(packEffort(workout, 250, 130)).toBeCloseTo(1);
    expect(packEffort(workout, 250, 999)).toBeCloseTo(0.6);
  });
});
