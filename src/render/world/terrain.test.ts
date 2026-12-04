import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { drain } from '../../shared/util/background';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { BACKDROP_RENDER_ORDER, GROUND_PLANE_RENDER_ORDER, Terrain, splitByWild } from './terrain';
import { WorldLayout } from './world-layout';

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

describe('Terrain.advance', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);

  it('étale la construction sur plusieurs appels, sans jamais retirer un morceau avant que son remplaçant existe', () => {
    const terrain = drain(Terrain.build(layout, 400));
    const p = { x: 0, z: 0 };
    let calls = 0;
    let seen = 0;
    // Tranche nulle : une seule étape par appel, donc plus d'un appel pour un seul morceau.
    do {
      terrain.advance(p.x, p.z, 0);
      calls++;
      expect(terrain.chunkCount).toBeGreaterThanOrEqual(seen); // aucun trou : le nombre de morceaux ne baisse pas
      seen = terrain.chunkCount;
    } while (terrain.pendingBuild && calls < 100_000);
    expect(calls).toBeGreaterThan(terrain.chunkCount); // plusieurs appels par morceau
    expect(terrain.chunkCount).toBeGreaterThan(0);
  });
});

describe('ordre de dessin du sol', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);

  it('dessine le relief lointain après les morceaux proches, et le sol de fond après lui, où que soit la caméra', () => {
    const terrain = drain(Terrain.build(layout, 200));
    const backdrop = [...terrain.group.children] as THREE.Mesh[]; // avant tout morceau : le seul relief lointain
    terrain.prime(0, 0);
    const chunks = (terrain.group.children as THREE.Mesh[]).filter((m) => !backdrop.includes(m));
    expect(backdrop.length).toBeGreaterThan(0);
    expect(chunks.length).toBeGreaterThan(0);
    // Le rang passe avant la distance dans le tri de three.js : il vaut donc quel que soit le sens où l'on regarde.
    for (const far of backdrop) for (const near of chunks) expect(far.renderOrder).toBeGreaterThan(near.renderOrder);
    expect(GROUND_PLANE_RENDER_ORDER).toBeGreaterThan(BACKDROP_RENDER_ORDER);
  });
});
