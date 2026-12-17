import { describe, expect, it } from 'vitest';
import { BENCH, DESK, OBJECTS, SPOTS, type Box } from './layout';
import { routeTo, type Point } from './route';

const OBSTACLES: readonly Box[] = [OBJECTS.bike, BENCH, DESK];
const inside = (p: Point, o: Box, margin = 0) => p.x > o.min[0] - margin && p.x < o.max[0] + margin && p.z > o.min[2] - margin && p.z < o.max[2] + margin;

/** Le trajet passe-t-il dans un obstacle ? Échantillonné tous les 2 cm. */
function crosses(path: readonly Point[]): boolean {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.02));
    for (let k = 0; k <= n; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
      if (OBSTACLES.some((o) => inside(p, o))) return true;
    }
  }
  return false;
}

describe('les trajets du vestiaire', () => {
  it('va du mur au vestiaire et en revient sans traverser le banc ni le vélo', () => {
    for (const [a, b] of [
      [SPOTS.home, SPOTS.dressing],
      [SPOTS.dressing, SPOTS.home],
      [SPOTS.wardrobe, SPOTS.dressing],
    ] as const) {
      const path = [a, ...routeTo(a, b)];
      expect(path.at(-1)).toMatchObject({ x: b.x, z: b.z });
      expect(crosses(path)).toBe(false);
    }
  });

  it('la place du vestiaire (devant la penderie) est libre à 0,3 m autour, face à la caméra', () => {
    expect(OBSTACLES.some((o) => inside(SPOTS.dressing, o, 0.3))).toBe(false);
    expect(SPOTS.dressing.yaw).toBe(0);
  });
});

describe('les trajets vers les chaussures', () => {
  it('contournent le banc, de l’arrière, du vestiaire et du bureau', () => {
    for (const from of [SPOTS.home, SPOTS.dressing, SPOTS.computer, SPOTS.board]) {
      const path = [from, ...routeTo(from, SPOTS.shoes)];
      expect(path.at(-1)).toMatchObject({ x: SPOTS.shoes.x, z: SPOTS.shoes.z });
      expect(crosses(path)).toBe(false);
    }
  });
});
