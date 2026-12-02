import { describe, expect, it } from 'vitest';
import { LEFT_FREE_M, LEFT_ONCOMING_M, PASS_STEP_M, PassingPlanner, RIGHT_EDGE_M, pairOf, type PassingRider } from './passing';

const BASE = -1.6;

/** Coureur sur une route droite vers +x ; `facing` : il vient en face (`x` reste la position sur la route). */
const rider = (id: number, x: number, speedMs: number, facing = false): PassingRider => ({
  id, x, y: 0, z: 0, heading: facing ? Math.PI : 0, speedMs, baseM: BASE,
});

/** Fait rouler les coureurs `seconds` secondes ; `each` voit les places à chaque pas. */
function roll(planner: PassingPlanner, riders: PassingRider[], seconds: number, each?: (offsets: ReadonlyMap<number, number>) => void) {
  const dt = 0.05;
  let offsets: ReadonlyMap<number, number> = planner.update(0, riders);
  for (let t = 0; t < seconds; t += dt) {
    for (const r of riders) r.x += Math.cos(r.heading) * r.speedMs * dt;
    offsets = planner.update(dt, riders);
    each?.(offsets);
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
    const offsets = roll(planner, riders, 10, (o) => {
      check(o);
      widest = Math.max(widest, o.get(1)!);
      expect(o.get(2)).toBeCloseTo(BASE);
    });
    expect(widest).toBeCloseTo(BASE + PASS_STEP_M, 1);
    expect(offsets.get(1)).toBeCloseTo(BASE, 1);
  });

  it('reste à gauche tant qu’il est à hauteur, même si les vitesses s’égalisent', () => {
    const riders = [rider(1, 0, 10), rider(2, 8, 8)];
    const planner = new PassingPlanner();
    roll(planner, riders, 4);
    riders[0]!.speedMs = 8; // à 0 m l'un de l'autre
    expect(roll(planner, riders, 5).get(1)).toBeCloseTo(BASE + PASS_STEP_M, 1);
  });

  it('empile les dépassements simultanés : le troisième passe plus à gauche', () => {
    const riders = [rider(1, 0, 12), rider(2, 7, 9), rider(3, 12, 6)];
    let widest = BASE;
    const check = noContact(riders);
    roll(new PassingPlanner(), riders, 8, (o) => {
      check(o);
      widest = Math.max(widest, o.get(1)!);
    });
    expect(widest).toBeGreaterThan(BASE + 1.5 * PASS_STEP_M);
    expect(widest).toBeLessThanOrEqual(LEFT_FREE_M);
  });

  it('sépare deux coureurs qui en doublent un même troisième côte à côte', () => {
    const riders = [rider(1, 0, 10), rider(2, 0.5, 10), rider(3, 12, 6)];
    const planner = new PassingPlanner();
    roll(planner, riders.slice(), 1.5);
    const offsets = planner.update(0.05, riders);
    expect(Math.abs(offsets.get(1)! - offsets.get(2)!)).toBeGreaterThan(0.7);
  });

  it('ne va pas sur la voie d’en face quand quelqu’un arrive', () => {
    const riders = [rider(1, 0, 10), rider(2, 10, 7), rider(3, 70, 9, true)];
    const check = noContact(riders);
    roll(new PassingPlanner(), riders, 7, (o) => {
      check(o);
      const me = riders[0]!;
      const other = riders[2]!;
      if (Math.abs(me.x - other.x) < 3) expect(o.get(1)!).toBeLessThanOrEqual(LEFT_ONCOMING_M + 0.05);
    });
  });

  it('compromis à trois de front avec quelqu’un en face : tout le monde serre à droite, sans sortir de la route', () => {
    const riders = [rider(1, 0, 12), rider(2, 7, 9), rider(3, 12, 6), rider(4, 90, 9, true), rider(5, 98, 11, true)];
    const check = noContact(riders);
    roll(new PassingPlanner(), riders, 8, (o) => {
      check(o);
      for (const v of o.values()) expect(v).toBeGreaterThanOrEqual(RIGHT_EDGE_M - 0.01);
      for (const a of riders.slice(0, 3)) {
        for (const b of riders.slice(3)) {
          if (Math.abs(a.x - b.x) < 2) expect(-o.get(b.id)! - o.get(a.id)!).toBeGreaterThan(0.6);
        }
      }
    });
  });

  it('oublie un coureur parti : celui qui le doublait se rabat', () => {
    const planner = new PassingPlanner();
    const riders = [rider(1, 0, 10), rider(2, 5, 7)];
    roll(planner, riders, 1);
    const offsets = roll(planner, [riders[0]!], 3);
    expect(offsets.has(2)).toBe(false);
    expect(offsets.get(1)).toBeCloseTo(BASE, 1);
  });
});

describe('pairOf', () => {
  /** Coureur sur un virage de rayon `r`, à l'abscisse `s`. */
  const onArc = (r: number, s: number, facing = false): PassingRider => ({
    id: s, x: r * Math.sin(s / r), y: 0, z: r * (1 - Math.cos(s / r)), heading: s / r + (facing ? Math.PI : 0), speedMs: 8, baseM: BASE,
  });

  it('reconnaît la même route dans un virage serré, dans les deux sens', () => {
    expect(pairOf(onArc(30, 0), onArc(30, 15))?.way).toBe('same');
    expect(pairOf(onArc(30, 0), onArc(30, 25, true))?.way).toBe('facing');
  });

  it('ignore l’autre branche d’un lacet, une route qui croise et une route au-dessus', () => {
    const a = rider(1, 0, 8);
    expect(pairOf(a, { ...rider(2, 10, 8, true), z: 9 })).toBeUndefined();
    expect(pairOf(a, { ...rider(2, 3, 8), heading: Math.PI / 2 })).toBeUndefined();
    expect(pairOf(a, { ...rider(2, 3, 8), y: 12 })).toBeUndefined();
  });
});
