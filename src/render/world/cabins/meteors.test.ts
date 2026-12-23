import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { uniform } from 'three/tsl';
import { buildMeteors, meteorAt, METEORS } from './meteors';

const ahead = new THREE.Vector3(0, 0, -1);
/** Les instants d'une minute où l'étoile filante `i` se voit. */
const seen = (i: number) =>
  Array.from({ length: 1200 }, (_, k) => k * 0.05)
    .map((t) => ({ t, m: meteorAt(t, i, ahead) }))
    .filter(({ m }) => m.burn > 0);

describe('les étoiles filantes', () => {
  it('rares : chacune ne se voit qu’un court moment de sa période', () => {
    for (let i = 0; i < METEORS.length; i++) expect(seen(i).length / 1200).toBeLessThan(0.2);
  });

  it('devant le cycliste, au-dessus de l’horizon, la traîne derrière la tête', () => {
    for (let i = 0; i < METEORS.length; i++) {
      for (const { t, m } of seen(i)) {
        expect(m.head.z).toBeLessThan(0);
        expect(m.head.y).toBeGreaterThan(0);
        const later = meteorAt(t + 0.05, i, ahead);
        // Ce que la tête parcourt ensuite s'éloigne de la traîne.
        if (later.burn > 0) expect(later.head.distanceTo(m.tail)).toBeGreaterThan(m.head.distanceTo(m.tail) - 1e-9);
      }
    }
  });

  it('les sommets suivent le temps, sans rien créer en route', () => {
    const meteors = buildMeteors(uniform(1));
    const position = meteors.mesh.geometry.getAttribute('position');
    const { t } = seen(0)[5]!;
    meteors.update(t, ahead);
    const before = Array.from(position.array);
    meteors.update(t + 0.1, ahead);
    expect(meteors.mesh.geometry.getAttribute('position')).toBe(position);
    expect(Array.from(position.array)).not.toEqual(before);
  });
});
