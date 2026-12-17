import { BENCH, DESK, OBJECTS, SPOTS, type Box } from './layout';

/** Un point au sol du garage. */
export interface Point {
  x: number;
  z: number;
}

/** Ce qu'on ne traverse pas en marchant. */
const OBSTACLES: readonly Box[] = [OBJECTS.bike, BENCH, DESK];
/** Le passage derrière le vélo, par où l'on gagne le bureau. */
const CORNER: Point = { x: 1.9, z: -1.2 };
/** Le passage à gauche du banc (de l'arrière vers l'avant), par où l'on gagne les chaussures : entre le banc et la penderie. */
const WEST: Point[] = [
  { x: -1.7, z: -0.6 },
  { x: -1.7, z: 0.1 },
];
/** Pas, en m, auquel un trajet est vérifié. */
const PROBE_M = 0.02;

const clear = (a: Point, b: Point): boolean => {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / PROBE_M));
  for (let k = 0; k <= n; k++) {
    const x = a.x + ((b.x - a.x) * k) / n;
    const z = a.z + ((b.z - a.z) * k) / n;
    if (OBSTACLES.some((o) => x > o.min[0] && x < o.max[0] && z > o.min[2] && z < o.max[2])) return false;
  }
  return true;
};

/** Les points à suivre pour aller de `from` à `to` : tout droit si la voie est libre, sinon par le fond du garage. */
export function routeTo(from: Point, to: Point): Point[] {
  const back: Point = SPOTS.home;
  const detours: Point[][] = [[], [back], [CORNER], [back, CORNER], [CORNER, back], WEST, [...WEST].reverse(), [back, ...WEST], [...[...WEST].reverse(), back], [CORNER, back, ...WEST], [...[...WEST].reverse(), back, CORNER]];
  const via = detours.find((d) => [from, ...d, to].every((p, i, all) => i === 0 || clear(all[i - 1]!, p))) ?? [];
  return [...via, to];
}
