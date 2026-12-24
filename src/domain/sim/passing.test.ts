import { describe, expect, it } from 'vitest';
import { LEFT_LIMIT_M, PASS_STEP_M, RIGHT_EDGE_M } from './lane-fit';
import { PassingPlanner, alongOf, type PassingRider } from './passing';

const BASE = -1.6;
const DT = 0.05;

/** Coureur sur une route droite vers +x ; `facing` : il vient en face (`x` reste la position sur la route). */
const rider = (id: number, x: number, speedMs: number, facing = false, baseM = BASE): PassingRider => ({
  id, x, y: 0, z: 0, heading: facing ? Math.PI : 0, speedMs, baseM,
});

/** Fait rouler les coureurs `seconds` secondes ; `each` voit les places à chaque pas. */
function roll(planner: PassingPlanner, riders: PassingRider[], seconds: number, each?: (offsets: ReadonlyMap<number, number>, t: number) => void) {
  let offsets: ReadonlyMap<number, number> = planner.update(0, riders);
  for (let i = 1; i <= Math.round(seconds / DT); i++) {
    for (const r of riders) r.x += Math.cos(r.heading) * r.speedMs * DT;
    offsets = planner.update(DT, riders);
    each?.(offsets, i * DT);
  }
  return offsets;
}

/** Position de chaque coureur dans le repère de la route vers +x. */
const world = (r: PassingRider, offsets: ReadonlyMap<number, number>) => ({ x: r.x, lat: offsets.get(r.id)! * Math.cos(r.heading) });

/** Vérifie à chaque pas qu'aucune paire ne se rentre dedans : jamais à la fois proches en long et en travers. */
const noContact = (riders: PassingRider[]) => (offsets: ReadonlyMap<number, number>) => {
  for (const a of riders) {
    for (const b of riders) {
      if (a.id >= b.id) continue;
      const p = world(a, offsets);
      const q = world(b, offsets);
      if (Math.abs(p.x - q.x) < 1.2) expect(Math.abs(p.lat - q.lat), `coureurs ${a.id} et ${b.id} à x=${p.x.toFixed(1)}`).toBeGreaterThan(0.55);
    }
  }
};

const inLane = (offsets: ReadonlyMap<number, number>) => {
  for (const v of offsets.values()) {
    expect(v).toBeLessThanOrEqual(LEFT_LIMIT_M);
    expect(v).toBeGreaterThanOrEqual(RIGHT_EDGE_M);
  }
};

describe('PassingPlanner', () => {
  it('laisse chacun à sa place quand personne ne rattrape personne', () => {
    const offsets = roll(new PassingPlanner(), [rider(1, 0, 8), rider(2, 5, 8)], 3);
    expect([...offsets.values()]).toEqual([BASE, BASE]);
  });

  it('déporte à gauche celui qui double, laisse l’autre, puis le rabat', () => {
    const riders = [rider(1, 0, 10), rider(2, 15, 7)];
    const planner = new PassingPlanner();
    const check = noContact(riders);
    let widest = BASE;
    let fastest = 0;
    const offsets = roll(planner, riders, 12, (o) => {
      check(o);
      widest = Math.max(widest, o.get(1)!);
      fastest = Math.max(fastest, planner.driftOf(1));
      expect(o.get(2)).toBeCloseTo(BASE);
    });
    expect(widest).toBeCloseTo(BASE + PASS_STEP_M, 1);
    expect(offsets.get(1)).toBeCloseTo(BASE, 1);
    expect(fastest).toBeGreaterThan(0.5);
    expect(planner.driftOf(99)).toBe(0);
  });

  it('reste dans la roue jusqu’au dernier moment, puis passe à côté sans toucher', () => {
    const riders = [rider(1, 0, 9), rider(2, 12, 8)];
    let abreast = 0;
    roll(new PassingPlanner(), riders, 14, (o) => {
      const along = riders[1]!.x - riders[0]!.x;
      if (along > 3) expect(o.get(1), `à ${along.toFixed(1)} m de lui`).toBeCloseTo(BASE, 2);
      if (Math.abs(along) <= 1.8) {
        abreast++;
        expect(Math.abs(o.get(1)! - o.get(2)!), `à ${along.toFixed(1)} m de lui`).toBeGreaterThanOrEqual(0.6);
      }
    });
    expect(abreast).toBeGreaterThan(0);
  });

  it('se remet dans la roue s’il renonce avant de l’avoir rejoint', () => {
    const riders = [rider(1, 0, 14), rider(2, 14, 8)];
    const planner = new PassingPlanner();
    roll(planner, riders, 1.2); // lié de loin, à 6 m/s de rapprochement
    riders[0]!.speedMs = 8.3;
    expect(roll(planner, riders, 5).get(1)).toBeCloseTo(BASE, 1);
  });

  it('reste à gauche tant qu’il est à hauteur, même si les vitesses s’égalisent', () => {
    const riders = [rider(1, 0, 10), rider(2, 8, 8)];
    const planner = new PassingPlanner();
    roll(planner, riders, 4);
    riders[0]!.speedMs = 8; // à 0 m l'un de l'autre
    expect(roll(planner, riders, 5).get(1)).toBeCloseTo(BASE + PASS_STEP_M, 1);
  });

  it('trois de front : chacun serre, sans franchir la ligne', () => {
    const riders = [rider(1, 0, 12), rider(2, 7, 9), rider(3, 12, 6)];
    const check = noContact(riders);
    let widest = 0;
    roll(new PassingPlanner(), riders, 8, (o) => {
      check(o);
      inLane(o);
      widest = Math.max(widest, o.get(1)! - o.get(3)!);
    });
    expect(widest).toBeGreaterThan(1.8);
  });

  it('sépare deux coureurs qui en doublent un même troisième côte à côte', () => {
    const riders = [rider(1, 0, 10), rider(2, 0.5, 10), rider(3, 12, 6)];
    const planner = new PassingPlanner();
    roll(planner, riders, 1.5);
    const offsets = planner.update(DT, riders);
    expect(Math.abs(offsets.get(1)! - offsets.get(2)!)).toBeGreaterThan(0.7);
  });

  it('ne franchit jamais la ligne centrale, avec ou sans monde en face', () => {
    const riders = [rider(1, 0, 12), rider(2, 7, 9), rider(3, 12, 6), rider(4, 90, 9, true), rider(5, 98, 11, true)];
    const check = noContact(riders);
    roll(new PassingPlanner(), riders, 8, (o) => {
      check(o);
      inLane(o);
    });
  });

  it('sépare deux coureurs côte à côte à la même allure', () => {
    const offsets = roll(new PassingPlanner(), [rider(1, 0, 8), rider(2, 0, 8)], 3);
    expect(Math.abs(offsets.get(1)! - offsets.get(2)!)).toBeGreaterThanOrEqual(0.8);
  });

  it('garde l’ordre malgré la gigue de deux coureurs à hauteur', () => {
    const riders = [rider(1, 0, 8), rider(2, 0, 8)];
    const planner = new PassingPlanner();
    const seen: number[][] = [];
    for (let i = 0; i < 100; i++) {
      riders[1]!.x = riders[0]!.x + (i % 2 ? 0.05 : -0.05);
      const o = planner.update(DT, riders);
      if (i * DT > 2) seen.push([o.get(1)!, o.get(2)!]);
      for (const r of riders) r.x += r.speedMs * DT;
    }
    for (const k of [0, 1]) expect(Math.max(...seen.map((s) => s[k]!)) - Math.min(...seen.map((s) => s[k]!))).toBeLessThan(0.05);
  });

  it.each([
    { gap: 1.8, swing: 0.3, periodS: 5 },
    { gap: 2, swing: 0.5, periodS: 8 },
  ])('dans la roue à $gap m ± $swing : pas d’ondulation', ({ gap, swing, periodS }) => {
    const riders = [rider(1, 0, 8), rider(2, gap, 8)];
    const planner = new PassingPlanner();
    let turns = 0;
    let way = 0;
    let extreme = BASE;
    for (let i = 0; i < 60 / DT; i++) {
      const wave = (2 * Math.PI * i * DT) / periodS;
      riders[0]!.speedMs = 8 - ((swing * 2 * Math.PI) / periodS) * Math.cos(wave);
      riders[0]!.x = riders[1]!.x - gap - swing * Math.sin(wave);
      const now = planner.update(DT, riders).get(1)!;
      // Un changement de sens : on revient de plus de 15 cm sur ce qu'on avait fait.
      const back = way >= 0 && now < extreme - 0.15;
      if (back || (way <= 0 && now > extreme + 0.15)) {
        if (way) turns++;
        way = back ? -1 : 1;
        extreme = now;
      } else if ((way > 0 && now > extreme) || (way < 0 && now < extreme)) extreme = now;
      riders[1]!.x += riders[1]!.speedMs * DT;
    }
    expect(turns).toBeLessThanOrEqual(2);
  });

  it('ne fait pas de va-et-vient au seuil de rattrapage', () => {
    const riders = [rider(1, 0, 8.4), rider(2, 6, 8)];
    const planner = new PassingPlanner();
    let last = BASE;
    let way = 0;
    let turns = 0;
    for (let i = 0; i < 500; i++) {
      riders[0]!.speedMs = i % 2 ? 8.45 : 8.35;
      for (const r of riders) r.x += r.speedMs * DT;
      const now = planner.update(DT, riders).get(1)!;
      if (Math.abs(now - last) > 0.001) {
        const next = Math.sign(now - last);
        if (way && next !== way) turns++;
        way = next;
      }
      last = now;
    }
    expect(way).not.toBe(0);
    expect(turns).toBeLessThanOrEqual(2);
  });

  it('16 coureurs au même point à l’arrêt : tous dans la voie, immobiles une fois placés', () => {
    const riders = [-1, ...Array.from({ length: 15 }, (_, i) => i + 1)].map((id) => rider(id, 0, 0, false, BASE + ((((id * 7) % 5) + 5) % 5 - 2) * 0.32));
    let settled: number[] | undefined;
    roll(new PassingPlanner(), riders, 8, (o, t) => {
      inLane(o);
      if (t < 5) return;
      const now = riders.map((r) => o.get(r.id)!);
      settled ??= now;
      now.forEach((v, i) => expect(Math.abs(v - settled![i]!)).toBeLessThan(0.01));
    });
  });

  it('oublie un coureur parti en plein dépassement : celui qui le doublait se rabat sans saut', () => {
    const planner = new PassingPlanner();
    const riders = [rider(1, 0, 10), rider(2, 5, 7)];
    let last = roll(planner, riders, 1.5).get(1)!;
    expect(last).toBeGreaterThan(BASE);
    const offsets = roll(planner, [riders[0]!], 4, (o) => {
      expect(Math.abs(o.get(1)! - last)).toBeLessThan(0.08);
      last = o.get(1)!;
    });
    expect(offsets.has(2)).toBe(false);
    expect(offsets.get(1)).toBeCloseTo(BASE, 1);
  });

  it('un nouveau venu paraît à sa place, sans glisser depuis ailleurs', () => {
    const planner = new PassingPlanner();
    const first = rider(1, 0, 8);
    roll(planner, [first], 1);
    const offsets = planner.update(DT, [first, rider(2, first.x, 8)]);
    expect(offsets.get(2)).toBeCloseTo(BASE + PASS_STEP_M);
    expect(planner.driftOf(2)).toBe(0);
  });
});

describe('alongOf', () => {
  /** Coureur sur un virage de rayon `r`, à l'abscisse `s`. */
  const onArc = (r: number, s: number, facing = false): PassingRider => ({
    id: s, x: r * Math.sin(s / r), y: 0, z: r * (1 - Math.cos(s / r)), heading: s / r + (facing ? Math.PI : 0), speedMs: 8, baseM: BASE,
  });

  it('reconnaît la même route dans un virage serré', () => {
    expect(alongOf(onArc(30, 0), onArc(30, 15))).toBeCloseTo(15, 0);
  });

  it('ignore le sens contraire, l’autre branche d’un lacet, une route qui croise et une route au-dessus', () => {
    const a = rider(1, 0, 8);
    expect(alongOf(onArc(30, 0), onArc(30, 25, true))).toBeUndefined();
    expect(alongOf(a, { ...rider(2, 10, 8), z: 9 })).toBeUndefined();
    expect(alongOf(a, { ...rider(2, 3, 8), heading: Math.PI / 2 })).toBeUndefined();
    expect(alongOf(a, { ...rider(2, 3, 8), y: 12 })).toBeUndefined();
  });
});
