import { describe, expect, it } from 'vitest';
import type { Target, Workout } from '../workout/model';
import type { PackZone } from './effort-zone';
import { BEHIND_CLEAR_M, formationEffort, Pack, PACK_ALONG_MS, PACK_SIDE_MS, packEffort, packTargets, RELAY_S, type PackPlace, type PackRider } from './pack';

const r = (ids: number[], idle: number[] = []): PackRider[] => ids.map((id) => ({ id, rank: id, idle: idle.includes(id) }));
/** Un instant du relais `k` une fois chacun arrivé à sa nouvelle place. */
const settled = (k: number) => k * RELAY_S + 20;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const rounded = (m: ReadonlyMap<number, PackPlace>) =>
  Object.fromEntries([...m].map(([id, p]) => [id, [Math.round(p.alongM * 10) / 10 + 0, Math.round(p.sideM * 10) / 10 + 0]]));
const overlaps = (m: ReadonlyMap<number, PackPlace>): string[] => {
  const out: string[] = [];
  const all = [...m];
  for (const [i, [a, p]] of all.entries()) {
    expect(p.sideM).toBeGreaterThanOrEqual(-1.3 - 1e-9);
    expect(p.sideM).toBeLessThanOrEqual(1.2 + 1e-9);
    for (const [b, q] of all.slice(i + 1)) if (Math.abs(p.alongM - q.alongM) < 1.8 && Math.abs(p.sideM - q.sideM) < 0.8 - 1e-9) out.push(`${a}/${b}`);
  }
  return out;
};

describe('packTargets', () => {
  it('relais : la tête s’écarte, redescend sur un côté et les autres remontent', () => {
    expect(rounded(packTargets(r([0, 1, 2, 3]), 0, 0.75))).toEqual({ 0: [0, 0.6], 1: [-2.6, 0.6], 2: [-2.6, -0.6], 3: [0, -0.6] });
    expect(rounded(packTargets(r([0, 1, 2, 3]), settled(1), 0.75))).toEqual({ 1: [0, 0.6], 2: [-2.6, 0.6], 3: [-2.6, -0.6], 0: [0, -0.6] });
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
    expect(rounded(packTargets(r([0, 1]), settled(1), 0.75))).toEqual({ 1: [0, 0], 0: [-2.6, 0] });
  });

  it('un relais se fait en s’écartant d’abord : en file, la tête sort de l’axe avant de redescendre', () => {
    const at = rounded(packTargets(r([0, 1, 2]), RELAY_S + 0.1, 1));
    expect(at[0]).toEqual([0, 1.2]);
    expect(at[1]).toEqual([-3.2, 0]);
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
        if (!was) continue;
        expect(Math.abs(p.alongM - was.alongM)).toBeLessThanOrEqual(2 * PACK_ALONG_MS * dt + 1e-9);
        expect(Math.abs(p.sideM - was.sideM)).toBeLessThanOrEqual(PACK_SIDE_MS * dt + 1e-9);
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
    let out = pack.update(0.05, riders, 2, RELAY_S, 1);
    for (let t = 0.05; t < 1.5; t += 0.05) out = pack.update(0.05, riders, 2, RELAY_S + t, 1);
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

describe('formationEffort', () => {
  const block = (ftp: number, durationS: number) => ({ kind: 'steady' as const, durationS, target: { kind: 'ftp' as const, from: ftp, to: ftp } });
  const short = (s: number): Workout => ({ name: 'x', steps: Array.from({ length: 240 / s }, (_, i) => block(i % 2 ? 0.5 : 1.2, s)), messages: [], warnings: [] });

  it('des fractions courtes ne font pas respirer le peloton à chaque fraction', () => {
    for (const s of [15, 30]) {
      for (let t = 0; t < 240; t += 5) expect(formationEffort(short(s), 250, t)).toBeCloseTo(0.85);
    }
  });

  it('un bloc long donne son effort', () => {
    const workout: Workout = { name: 'x', steps: [block(0.6, 300), block(1, 300)], messages: [], warnings: [] };
    expect(formationEffort(workout, 250, -3)).toBeCloseTo(0.6);
    expect(formationEffort(workout, 250, 120)).toBeCloseTo(0.6);
    expect(formationEffort(workout, 250, 420)).toBeCloseTo(1);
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

describe('devant, dedans, derrière', () => {
  const z = (zones: PackZone[]): PackRider[] => zones.map((zone, id) => ({ id, rank: id, idle: false, zone }));

  it('tout le monde à la même place : le peloton d’aujourd’hui', () => {
    for (const zone of ['front', 'back'] as const) {
      expect(rounded(packTargets(z([zone, zone, zone, zone]), settled(1), 0.75))).toEqual(rounded(packTargets(r([0, 1, 2, 3]), settled(1), 0.75)));
    }
  });

  it('devant passe devant, derrière ferme la marche, avant les arrêtés', () => {
    const p = packTargets([...z(['pack', 'front', 'back', 'pack']), { id: 4, rank: 4, idle: true }], 0, 0.75);
    const along = (id: number) => p.get(id)!.alongM;
    expect(along(1)).toBeGreaterThan(Math.max(along(0), along(3)));
    expect(Math.min(along(0), along(3))).toBeGreaterThan(along(2));
    expect(along(2)).toBeGreaterThan(along(4));
  });

  it('devant, on se relaie entre soi ; derrière, on ne se relaie pas', () => {
    const at = (k: number) => packTargets(z(['front', 'front', 'pack', 'pack', 'back', 'back']), settled(k), 1);
    const lead = (k: number) => [...at(k)].sort((a, b) => b[1].alongM - a[1].alongM)[0]![0];
    expect([lead(0), lead(1), lead(2)]).toEqual([0, 1, 0]);
    expect(at(1).get(4)).toEqual(at(0).get(4));
  });

  it('les trois places ne se chevauchent jamais, de 2 à 16 coureurs', () => {
    const names = ['front', 'pack', 'back'] as const;
    for (let n = 2; n <= 16; n++)
      for (let seed = 0; seed < 3; seed++)
        for (const effort of [0.6, 0.75, 1])
          for (let k = 0; k < 4; k++) expect(overlaps(packTargets(z(range(n).map((i) => names[(i * 7 + seed) % 3]!)), settled(k), effort))).toEqual([]);
  });

  it('un seul qui change de place ne rebat pas les autres, même tard dans la sortie', () => {
    for (const n of [6, 8, 12])
      for (const effort of [0.75, 1])
        for (let k = 0; k < 2 * n; k++)
          for (const zone of ['front', 'back'] as const) {
            const before = packTargets(z(range(n).map(() => 'pack')), settled(k), effort);
            const after = packTargets(z(range(n).map((i) => (i === n - 1 ? zone : 'pack'))), settled(k), effort);
            const moved = range(n - 1).filter((i) => Math.abs(after.get(i)!.alongM - before.get(i)!.alongM) > 3.3);
            expect(moved, `${n} coureurs à ${effort}, relais ${k}, un ${zone}`).toEqual([]);
          }
  });

  // Pendant un changement de place, deux silhouettes peuvent se frôler, pas plus longtemps que lorsqu'on s'arrête.
  it('un changement de place ne laisse personne dans la roue d’un autre', () => {
    const names = ['front', 'pack', 'back'] as const;
    let worst = 0;
    for (const n of [2, 3, 4, 6, 8, 12])
      for (const effort of [0.6, 0.75, 1])
        for (let self = 0; self < Math.min(n, 4); self++)
          for (let seed = 0; seed < 6; seed++) {
            const startS = [0, 610, 1790][seed % 3]!; // les relais tournent avec l'horloge : tôt comme tard
            const pack = new Pack();
            const held = new Map<string, number>();
            for (let f = 0; f < 29 * 30; f++) {
              const t = f / 30;
              const zone = (i: number): PackZone => (t < 8 || t >= 18 ? 'pack' : seed < 3 ? names[(i * 7 + seed) % 3]! : i === (seed - 3) % n ? (seed % 2 ? 'front' : 'back') : 'pack');
              const places = [...pack.update(1 / 30, z(range(n).map(zone)), self, startS + t, effort)].filter(([, p]) => p.alongM >= -3.3);
              for (const [i, [a, p]] of places.entries())
                for (const [b, q] of places.slice(i + 1)) {
                  const over = Math.abs(p.alongM - q.alongM) < 1.6 && Math.abs(p.sideM - q.sideM) < 0.45;
                  const s = over ? (held.get(`${a}/${b}`) ?? 0) + 1 / 30 : 0;
                  held.set(`${a}/${b}`, s);
                  worst = Math.max(worst, s);
                }
            }
          }
    expect(worst).toBeLessThan(2);
  }, 60_000);
});
