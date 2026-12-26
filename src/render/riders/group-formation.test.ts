import { afterEach, describe, expect, it } from 'vitest';
import type { Workout } from '../../domain/workout/model';
import type { RemoteRiderView } from '../../infra/net/world-client';
import { GroupFormation, setVirtualRiders, type PackInfo } from './group-formation';

const me = 1000;
const pointAt = (d: number) => ({ x: Math.max(0, d), y: 0, z: 0, heading: 0, edgeId: 'e' });
const rider = (slot: number, d: number, groupRank?: number, over: Partial<RemoteRiderView> = {}): RemoteRiderView => ({
  slot, name: `n${slot}`, d, point: pointAt(d), gradePct: 0, speedMs: 3, cadenceRpm: 80, powerW: 100, riding: true, figure: 'm', sport: 'bike', outfit: {}, activity: 'free',
  ...(groupRank === undefined ? {} : { groupRank }),
  ...over,
});
const workout: Workout = { name: 'x', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.7, to: 0.7 } }], messages: [], warnings: [] };
const info = (over: Partial<PackInfo> = {}): PackInfo => ({ elapsedS: 0, selfRank: 1, selfSlot: 1, workout, ftpW: 250, ...over });
const self = { dist: me, speedMs: 6, powerW: 180 };

describe('GroupFormation', () => {
  it('place les membres autour de moi, quoi que dise le réseau', () => {
    // À deux, au tempo : en file, Lucie (rang 0) devant moi.
    for (const lag of [-8, 5]) {
      const out = new GroupFormation().update(0.05, [rider(2, me + lag, 0)], self, info(), pointAt);
      const lucie = out.riders[0]!;
      expect(lucie.point.x).toBeCloseTo(me + 2.6);
      expect(lucie.sideM).toBe(0);
      expect(lucie.inPack).toBe(true);
      expect(lucie.speedMs).toBe(6);
      expect(lucie.cadenceRpm).toBe(80); // ses jambes restent les siennes
      expect(out.selfSideM).toBe(0);
      expect(out.behind).toBe(false);
    }
  });

  it('dit quand quelqu’un roule derrière moi', () => {
    const out = new GroupFormation().update(0.05, [rider(2, me, 1)], self, info({ selfRank: 0 }), pointAt);
    expect(out.riders[0]!.point.x).toBeCloseTo(me - 2.6);
    expect(out.behind).toBe(true);
  });

  it('personne à la place de la caméra : au-delà du premier rang de derrière, on passe dans son dos', () => {
    // En file à l'effort, je mène : Lucie 3,2 m derrière, Marc au rang suivant.
    const hard: Workout = { ...workout, steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 1, to: 1 } }] };
    const out = new GroupFormation().update(0.05, [rider(2, me, 1), rider(3, me, 2)], self, info({ selfRank: 0, workout: hard }), pointAt);
    expect(out.riders[0]!.point.x).toBeCloseTo(me - 3.2);
    expect(out.riders[1]!.point.x).toBeLessThan(me - 8);
    expect(out.behind).toBe(true);
  });

  it('au départ, ceux de derrière sont derrière la ligne, pas sur moi', () => {
    const out = new GroupFormation().update(0.05, [rider(2, 0, 1)], { ...self, dist: 0 }, info({ selfRank: 0 }), pointAt);
    expect(out.riders[0]!.point.x).toBeCloseTo(-2.6);
  });

  it('un départ change les rangs sans faire sauter personne', () => {
    for (const elapsed of [0, 45]) {
      const formation = new GroupFormation();
      const five = [rider(10, me, 0), rider(11, me, 1), rider(12, me, 2), rider(13, me, 3)];
      let out = formation.update(0.05, five, self, info({ selfRank: 4, selfSlot: 1, elapsedS: elapsed }), pointAt);
      const before = new Map(out.riders.map((r) => [r.slot, r.point.x]));
      // Le numéro 11 s'en va : les rangs suivants reculent d'un cran, comme dans la liste des membres.
      const four = [rider(10, me, 0), rider(12, me, 1), rider(13, me, 2)];
      out = formation.update(0.05, four, self, info({ selfRank: 3, selfSlot: 1, elapsedS: elapsed + 0.05 }), pointAt);
      for (const r of out.riders) expect(Math.abs(r.point.x - before.get(r.slot)!), `numéro ${r.slot} à ${elapsed} s`).toBeLessThan(1);
    }
  });

  it('laisse où le réseau les montre un membre loin de moi et un coureur hors du groupe', () => {
    const riders = [rider(2, me - 5), rider(3, me - 60, 0)];
    const out = new GroupFormation().update(0.05, riders, self, info(), pointAt);
    expect(out.riders[0]).toBe(riders[0]);
    expect(out.riders[1]).toBe(riders[1]);
    expect(out.selfSideM).toBe(0);
    expect(out.behind).toBe(false);
  });

  it('une roue libre ne fait pas perdre sa place ; un arrêt, si', () => {
    const formation = new GroupFormation();
    const coasting = [rider(2, me, 0, { powerW: 0 })];
    let out = formation.update(0.05, coasting, self, info(), pointAt);
    for (let t = 0; t < 2; t += 0.1) out = formation.update(0.1, coasting, self, info(), pointAt);
    expect(out.riders[0]!.point.x).toBeCloseTo(me + 2.6);
    for (let t = 0; t < 8; t += 0.1) out = formation.update(0.1, coasting, self, info(), pointAt);
    expect(out.riders[0]!.point.x).toBeLessThan(me);
    expect(out.behind).toBe(true);
  });

  it('devant de mon propre effort, ou derrière un membre qui l’est', () => {
    const mine = new GroupFormation().update(0.05, [rider(2, me, 0), rider(3, me, 2)], self, info({ selfZone: 'front' }), pointAt);
    expect(mine.selfZone).toBe('front');
    for (const r of mine.riders) expect(r.point.x).toBeLessThanOrEqual(me);
    const theirs = new GroupFormation().update(0.05, [rider(2, me, 1, { zone: 'front' })], self, info({ selfRank: 0 }), pointAt);
    expect(theirs.riders[0]!.point.x).toBeGreaterThan(me);
    expect(new GroupFormation().update(0.05, [], self, undefined, pointAt).selfZone).toBeUndefined();
  });

  it('hors groupe et sans coureurs virtuels, ne touche à rien', () => {
    const riders = [rider(2, me - 5)];
    const out = new GroupFormation().update(0.05, riders, self, undefined, pointAt);
    expect(out.riders).toBe(riders);
    expect(out.selfSideM).toBe(0);
    expect(out.behind).toBe(false);
  });
});

describe('coureurs virtuels (compte de développement)', () => {
  afterEach(() => setVirtualRiders(0));

  it('roulent avec moi, se relaient, puis repartent', () => {
    setVirtualRiders(3);
    const formation = new GroupFormation();
    let behind = false;
    let ahead = false;
    let out = formation.update(0.1, [], self, undefined, pointAt);
    expect(out.riders.map((r) => r.name)).toEqual(['Virtuel 1', 'Virtuel 2', 'Virtuel 3']);
    expect(new Set(out.riders.map((r) => r.slot)).size).toBe(3);
    for (let t = 0; t < 120; t += 0.1) {
      out = formation.update(0.1, [], self, undefined, pointAt);
      expect(out.riders.every((r) => r.inPack && r.speedMs === 6 && r.cadenceRpm > 0 && r.riding)).toBe(true);
      behind ||= out.behind;
      ahead ||= !out.behind;
    }
    expect(behind && ahead).toBe(true);
    setVirtualRiders(0);
    expect(formation.update(0.1, [], self, undefined, pointAt).riders).toEqual([]);
  });

  it('s’arrêtent avec moi', () => {
    setVirtualRiders(1);
    const out = new GroupFormation().update(0.1, [], { dist: me, speedMs: 0, powerW: 0 }, undefined, pointAt);
    expect(out.riders[0]).toMatchObject({ speedMs: 0, cadenceRpm: 0, riding: false });
  });

  it('suivent les membres quand la séance de groupe roule', () => {
    setVirtualRiders(2);
    const out = new GroupFormation().update(0.1, [rider(2, me, 0)], self, info(), pointAt);
    expect(out.riders.map((r) => r.groupRank)).toEqual([0, 2, 3]);
  });
});
