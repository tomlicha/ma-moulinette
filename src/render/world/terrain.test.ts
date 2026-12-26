import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { drain } from '../../shared/util/background';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { Journey } from '../../domain/sim/journey';
import { FAR_COLOR } from './far-relief';
import { BACKDROP_RENDER_ORDER, GROUND_PLANE_RENDER_ORDER, Terrain, WARM_GROUND } from './terrain';
import { WinterMask } from './winter';
import { WorldLayout } from './world-layout';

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

describe('matériau à roche', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);
  const terrain = drain(Terrain.build(layout, 200));
  const backdrop = terrain.group.children[0] as THREE.Mesh;
  const warm = terrain.group.getObjectByName(WARM_GROUND) as THREE.Mesh;
  const [meadow, rock] = warm.material as THREE.Material[];
  /** Les morceaux posés autour du point à `m` mètres du départ du parcours `course`. */
  const chunksAt = (course: string, m: number) => {
    const journey = new Journey(layout.network, course);
    for (let x = 0; x <= m; x += 10) journey.update(x);
    const p = journey.pointAt(m);
    terrain.prime(p.x, p.z);
    return (terrain.group.children as THREE.Mesh[]).filter((c) => c !== backdrop && c !== warm);
  };
  const triangles = (meshes: THREE.Mesh[], material: THREE.Material) =>
    meshes.reduce((n, m) => {
      if (!Array.isArray(m.material)) return n + (m.material === material ? m.geometry.getIndex()!.count / 3 : 0);
      return n + m.geometry.groups.filter((g) => (m.material as THREE.Material[])[g.materialIndex!] === material).reduce((s, g) => s + g.count / 3, 0);
    }, 0);

  it('est compilé avant la première image : un triangle nul, toujours dessiné, porte le pré et la roche', () => {
    expect(warm.frustumCulled).toBe(false);
    expect(warm.geometry.groups).toHaveLength(2);
    expect([...warm.geometry.getIndex()!.array].every((v) => v === 0)).toBe(true);
    expect(triangles([warm], rock!)).toBe(1);
    expect(triangles([warm], meadow!)).toBe(1);
    expect(rock).not.toBe(meadow);
  });

  it('disparaît après la première image : rien de plus à dessiner en roulant', () => {
    const mesh = drain(Terrain.build(layout, 200)).group.getObjectByName(WARM_GROUND) as THREE.Mesh;
    expect(mesh.visible).toBe(true);
    (mesh.onAfterRender as () => void)();
    expect(mesh.visible).toBe(false);
  });

  it('ne sert pas au relief lointain, qui a la matière commune de l’horizon et la couleur vue de loin', () => {
    expect(backdrop.material).not.toBe(rock);
    expect(backdrop.material).not.toBe(meadow);
    expect((backdrop.material as THREE.MeshLambertNodeMaterial).isMeshLambertNodeMaterial).toBe(true);
    expect(backdrop.geometry.getAttribute(FAR_COLOR)).toBeDefined();
    expect(Object.keys(backdrop.geometry.attributes).sort()).toEqual([FAR_COLOR, 'normal', 'position']);
    expect(backdrop.receiveShadow).toBe(false);
  });

  it('donne aux morceaux la même couleur vue de loin, pour s’y fondre au bord du rayon construit', () => {
    for (const c of chunksAt('col', 100)) expect(c.geometry.getAttribute(FAR_COLOR)).toBeDefined();
  });

  it('ne sert pas dans le pays inventé', () => {
    const chunks = chunksAt('col', 100);
    expect(chunks.length).toBeGreaterThan(0);
    expect(triangles(chunks, rock!)).toBe(0);
  });

  it('dans une vraie montagne, ne prend que les parois et les pentes raides', () => {
    const chunks = chunksAt('alpe-dhuez', 3000);
    const total = chunks.reduce((n, m) => n + m.geometry.getIndex()!.count / 3, 0);
    expect(triangles(chunks, rock!)).toBeGreaterThan(0);
    expect(triangles(chunks, rock!)).toBeLessThan(0.5 * total);
    expect(triangles(chunks, rock!) + triangles(chunks, meadow!)).toBe(total);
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

describe('part de pré du sol', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);
  /** La part de pré des sommets des morceaux posés autour du point à `s` mètres de la route `edge`. */
  const turfAround = (edge: string, s: number) => {
    const terrain = drain(Terrain.build(layout, 150));
    const backdrop = [...terrain.group.children];
    const p = layout.network.edges.get(edge)!.pointAt(s);
    terrain.prime(p.x, p.z);
    const chunks = (terrain.group.children as THREE.Mesh[]).filter((m) => !backdrop.includes(m));
    return chunks.flatMap((m) => Array.from(m.geometry.getAttribute('turf').array as Float32Array));
  };

  it('est entière dans les prés', () => {
    const turf = turfAround('vallee', 600);
    expect(Math.max(...turf.slice(0, 5000))).toBe(1);
    expect(turf.every((t) => t >= 0 && t <= 1)).toBe(true);
  });

  it('est nulle sur les trottoirs de Montréal', () => {
    expect(turfAround('montreal-parc', 300).some((t) => t < 0.1)).toBe(true);
  });
});

describe('hiver', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);
  /** Le pré, la roche (tenus par le triangle de préparation) et la matière du relief lointain. */
  const materials = (t: Terrain) => [
    ...((t.group.getObjectByName(WARM_GROUND) as THREE.Mesh).material as THREE.Material[]),
    (t.group.children[0] as THREE.Mesh).material as THREE.Material,
  ];

  it('couvre le pré et la roche de neige quand l’hiver est là', () => {
    const terrain = drain(Terrain.build(layout, 200, WinterMask.of(layout, true)));
    for (const m of materials(terrain)) expect(m.userData.snow).toBe(true);
  });

  it('ne touche à rien hors de la saison', () => {
    const terrain = drain(Terrain.build(layout, 200, WinterMask.of(layout, false)));
    for (const m of materials(terrain)) expect(m.userData.snow).toBeUndefined();
  });
});

describe('morceaux lointains réunis en tuiles', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);
  /** Les maillages posés par les morceaux (hors relief lointain). */
  const drawn = (t: Terrain, backdrop: THREE.Object3D[]) => (t.group.children as THREE.Mesh[]).filter((m) => !backdrop.includes(m));
  const triangles = (meshes: THREE.Mesh[]) => meshes.reduce((n, m) => n + m.geometry.getIndex()!.count / 3, 0);

  it('dessine les morceaux grossiers voisins en bien moins de maillages que de morceaux', () => {
    const terrain = drain(Terrain.build(layout, 1200));
    const backdrop = [...terrain.group.children];
    terrain.prime(3000, 3000);
    expect(terrain.chunkCount).toBeGreaterThan(100);
    expect(drawn(terrain, backdrop).length).toBeLessThan(terrain.chunkCount / 4);
  });

  it('garde toute la surface : autant de triangles qu’avec un maillage par morceau', () => {
    const terrain = drain(Terrain.build(layout, 600));
    const backdrop = [...terrain.group.children];
    terrain.prime(3000, 3000);
    const fine = terrain.fineChunkCount;
    expect(fine).toBeGreaterThan(0);
    // Un morceau fin : 32 × 32 mailles de 2 triangles et sa jupe (128 bandes de 4 triangles) ; un morceau grossier :
    // 8 × 8 mailles et sa jupe (32 bandes). Réunis avec leurs voisins, il ne s'en perd aucun.
    expect(triangles(drawn(terrain, backdrop))).toBe((2 * 32 * 32 + 4 * 128) * fine + (2 * 8 * 8 + 4 * 32) * (terrain.chunkCount - fine));
  });

  it('réunit aussi les morceaux fins, le long de la route : moins de maillages que de morceaux', () => {
    const terrain = drain(Terrain.build(layout, 600));
    const backdrop = [...terrain.group.children];
    terrain.prime(3000, 3000);
    const fine = drawn(terrain, backdrop).filter((m) => m.geometry.getAttribute('position').count % 1217 === 0);
    expect(terrain.fineChunkCount).toBeGreaterThan(3);
    expect(fine.length).toBeGreaterThan(0);
    expect(fine.length).toBeLessThan(terrain.fineChunkCount);
  });

  it('suit le cycliste : les tuiles de l’endroit quitté disparaissent, sans fuite de maillages', () => {
    const terrain = drain(Terrain.build(layout, 600));
    const backdrop = [...terrain.group.children];
    terrain.prime(3000, 3000);
    const first = drawn(terrain, backdrop).length;
    const disposed: THREE.BufferGeometry[] = [];
    for (const m of drawn(terrain, backdrop)) m.geometry.addEventListener('dispose', () => disposed.push(m.geometry));
    terrain.prime(9000, 3000);
    terrain.prime(9000, 3000);
    const after = drawn(terrain, backdrop);
    expect(after.length).toBeLessThan(first * 2);
    expect(disposed.length).toBeGreaterThan(0);
    expect(terrain.covers(3000, 3000)).toBe(false);
    expect(terrain.covers(9000, 3000)).toBe(true);
  });
});

describe('sphère englobante des maillages du sol', () => {
  it('est celle que calcule three.js : mêmes centre et rayon, sur les morceaux comme sur le relief lointain', () => {
    const layout = new WorldLayout(COL_DES_ERABLES);
    const terrain = drain(Terrain.build(layout, 600));
    terrain.prime(3000, 3000);
    const meshes = terrain.group.children as THREE.Mesh[];
    expect(meshes.length).toBeGreaterThan(3);
    let checked = 0;
    for (const m of meshes) {
      if (!m.geometry.boundingSphere) continue; // une tuile réunie : three.js calcule la sienne au premier rendu
      const given = m.geometry.boundingSphere.clone();
      m.geometry.computeBoundingSphere();
      const exact = m.geometry.boundingSphere!;
      checked++;
      expect(given.center.distanceTo(exact.center)).toBeLessThan(1e-3);
      expect(given.radius).toBeCloseTo(exact.radius, 2);
    }
    expect(checked).toBeGreaterThan(0);
  });
});
