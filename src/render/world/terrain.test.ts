import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { splitByWild } from './terrain';

/** Deux carrés de deux triangles côte à côte ; `wild` donne la valeur de chaque sommet. */
function strip(wild: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(wild.length * 3).map((_, i) => i), 3));
  g.setAttribute('wild', new THREE.BufferAttribute(new Float32Array(wild), 1));
  // Sommets 0-1-2 / 3-4-5 : bas et haut de la bande.
  g.setIndex([0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5]);
  return g;
}

describe('splitByWild', () => {
  it('met dans la vraie montagne tout triangle dont un sommet y est, le reste dans le pays inventé', () => {
    const { home, wild } = splitByWild(strip([0, 0, 0.3, 0, 0, 0]));
    expect([...home!.getIndex()!.array]).toEqual([0, 3, 1, 1, 3, 4]);
    expect([...wild!.getIndex()!.array]).toEqual([1, 4, 2, 2, 4, 5]);
  });

  it('partage les sommets : les deux parties lisent les mêmes attributs', () => {
    const g = strip([0, 0, 1, 0, 0, 1]);
    const { home, wild } = splitByWild(g);
    expect(home!.getAttribute('position')).toBe(g.getAttribute('position'));
    expect(wild!.getAttribute('wild')).toBe(g.getAttribute('wild'));
  });

  it('ne rend pas de partie vide', () => {
    expect(splitByWild(strip([0, 0, 0, 0, 0, 0])).wild).toBeUndefined();
    expect(splitByWild(strip([1, 1, 1, 1, 1, 1])).home).toBeUndefined();
  });
});
