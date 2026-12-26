import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { bakeSpots, inflateSpots } from './baked-spots';
import { bakeChristmas, inflateChristmas } from './baked-christmas';
import { christmasLayout } from './christmas-layout';
import { bakeSink } from './baked-writer';
import { bakedVariant, packBaked, unpackBaked, type BakedWorld } from './baked-world';
import { buildWorldSteps, WORLD_HIGH } from './world';
import { WorldLayout } from './world-layout';

const instanced = (root: THREE.Object3D, prefixes: string[]): THREE.InstancedMesh[] => {
  const found: THREE.InstancedMesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh && prefixes.some((p) => o.name.startsWith(p))) found.push(o as THREE.InstancedMesh);
  });
  return found.sort((a, b) => a.name.localeCompare(b.name));
};
const same = (a: ArrayLike<number>, b: ArrayLike<number>, n: number) => Buffer.from((a as Float32Array).buffer, (a as Float32Array).byteOffset, n * 4).equals(Buffer.from((b as Float32Array).buffer, (b as Float32Array).byteOffset, n * 4));

describe('le monde précalculé', () => {
  it('nomme les variantes de saison', () => {
    expect(bakedVariant(false, false)).toBe('plain-plain');
    expect(bakedVariant(true, true)).toBe('winter-xmas');
  });

  it('se range et se relit tel quel', () => {
    const world: BakedWorld = { cityBuildings: new Uint8Array([1, 2, 3, 4, 5]).buffer, tremblantLife: new Uint8Array([9, 8]).buffer };
    const back = unpackBaked(packBaked(world));
    expect(Object.keys(back).sort()).toEqual(['cityBuildings', 'tremblantLife']);
    expect([...new Uint8Array(back.cityBuildings!)]).toEqual([1, 2, 3, 4, 5]);
    expect([...new Uint8Array(back.tremblantLife!)]).toEqual([9, 8]);
  });

  it('relit le décor de Noël exactement', () => {
    const layout = drain(WorldLayout.build(COL_DES_ERABLES));
    const xmas = christmasLayout(layout, []);
    expect(xmas.trees.length).toBeGreaterThan(1000);
    expect(xmas.garlands.length).toBeGreaterThan(100);
    expect(inflateChristmas(bakeChristmas(xmas))).toEqual(xmas);
    const empty = { trees: [], canes: [], snowmen: [], gifts: [], garlands: [] };
    expect(inflateChristmas(bakeChristmas(empty))).toEqual(empty);
  });

  it('relit les emplacements de Mont-Tremblant exactement', () => {
    const spots = [
      { part: 'bush', x: 12345.678901234, y: 201.5, z: -98765.4321, yaw: 1.2345678901, color: 0xabcdef },
      { part: 'canoes', x: -1, y: 0, z: 2, yaw: -3.14159, color: 0x010203 },
      { part: 'bush', x: 0.1, y: 0.2, z: 0.3, yaw: 0.4, color: 0xffffff },
    ] as const;
    expect(inflateSpots(bakeSpots(spots))).toEqual(spots);
    expect(inflateSpots(bakeSpots([]))).toEqual([]);
  });

  it('donne au lancement le même monde que le calcul, bit à bit (hiver et Noël)', { timeout: 180_000 }, () => {
    const layout = drain(WorldLayout.build(COL_DES_ERABLES));
    const opts = { ...WORLD_HIGH, winter: true, christmas: true };
    const capture: BakedWorld = {};
    const built = drain(buildWorldSteps(layout, new THREE.Scene(), { ...opts, capture: bakeSink(capture) }));
    expect(Object.keys(capture).sort()).toEqual(['christmas', 'cityBuildings', 'cityStreets', 'roadside', 'terrain', 'tremblantLife', 'tremblantRoadside']);

    // Par le fichier, comme à l'application : rangé, relu.
    const baked = drain(buildWorldSteps(layout, new THREE.Scene(), { ...opts, baked: unpackBaked(packBaked(capture)) }));

    let compared = 0;
    const prefixes = ['city-', 'street-', 'tremblant-', 'roadside-'];
    const a = instanced(built.group, prefixes);
    const b = instanced(baked.group, prefixes);
    expect(a.length).toBeGreaterThan(20);
    expect(b.map((m) => `${m.name}:${m.count}`)).toEqual(a.map((m) => `${m.name}:${m.count}`));
    for (const [i, m] of a.entries()) {
      expect(same(b[i]!.instanceMatrix.array, m.instanceMatrix.array, m.count * 16), `${m.name} matrices`).toBe(true);
      expect(!!b[i]!.instanceColor, `${m.name} couleurs présentes`).toBe(!!m.instanceColor);
      if (m.instanceColor) expect(same(b[i]!.instanceColor!.array, m.instanceColor.array, m.count * 3), `${m.name} couleurs`).toBe(true);
      compared += m.count;
    }
    expect(compared).toBeGreaterThan(40_000);
    // Le mobilier de bord de route : ses lots, et les panneaux et poteaux que le fichier ne porte pas, sont les mêmes.
    expect(a.filter((m) => m.name.startsWith('roadside-')).reduce((n, m) => n + m.count, 0)).toBeGreaterThan(1000);
    const objects = (w: typeof built) => {
      let n = 0;
      w.group.traverse(() => n++);
      return n;
    };
    expect(objects(baked)).toBe(objects(built));
    // Le relief lointain : mêmes sommets, mêmes normales, mêmes couleurs.
    const backdrop = (w: typeof built) => {
      let mesh: THREE.Mesh | undefined;
      w.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!mesh && m.isMesh && m.frustumCulled === false && m.geometry.getAttribute('position')?.count > 50_000) mesh = m;
      });
      return mesh!;
    };
    const far = backdrop(built);
    const farBaked = backdrop(baked);
    expect(far).toBeDefined();
    for (const name of Object.keys(far.geometry.attributes)) {
      const a = far.geometry.getAttribute(name).array;
      expect(same(farBaked.geometry.getAttribute(name).array, a, a.length), `relief lointain ${name}`).toBe(true);
    }
    // Tout le monde, dans l'ordre : chaque maillage instancié (le décor de Noël compris) a les mêmes instances.
    const every = (w: typeof built) => {
      const list: THREE.InstancedMesh[] = [];
      w.group.traverse((o) => {
        if ((o as THREE.InstancedMesh).isInstancedMesh) list.push(o as THREE.InstancedMesh);
      });
      return list;
    };
    const all = every(built);
    const allBaked = every(baked);
    expect(allBaked.length).toBe(all.length);
    expect(all.length).toBeGreaterThan(100);
    for (const [i, m] of all.entries()) {
      expect(allBaked[i]!.count, `maillage ${i}`).toBe(m.count);
      expect(same(allBaked[i]!.instanceMatrix.array, m.instanceMatrix.array, m.count * 16), `maillage ${i} ${m.name}`).toBe(true);
    }
    expect(all.reduce((n, m) => n + m.count, 0)).toBeGreaterThan(60_000);
    // La chaussée d'en face de la 117 : mêmes sommets, mêmes normales, mêmes indices.
    const ribbons = (w: typeof built) => {
      let found: { name: string; geometry: THREE.BufferGeometry }[] = [];
      w.group.traverse((o) => {
        if (Array.isArray(o.userData.ribbons)) found = o.userData.ribbons;
      });
      return found;
    };
    expect(ribbons(built).map((r) => r.name)).toEqual(['asphalt', 'lines']);
    expect(ribbons(baked).map((r) => r.name)).toEqual(['asphalt', 'lines']);
    for (const [i, r] of ribbons(built).entries()) {
      const o = ribbons(baked)[i]!.geometry;
      expect(o.getAttribute('position').count, r.name).toBeGreaterThan(500);
      for (const k of ['position', 'normal']) expect(same(o.getAttribute(k).array, r.geometry.getAttribute(k).array, r.geometry.getAttribute(k).array.length), `${r.name} ${k}`).toBe(true);
      expect([...o.getIndex()!.array]).toEqual([...r.geometry.getIndex()!.array]);
    }
    // Ce que ces familles imposent au reste du monde : les emprises du décor.
    const clearings = (w: typeof built) => {
      let found: unknown;
      w.group.traverse((o) => {
        if (!found && o.children.length && o.children.every((c) => c.name.startsWith('tremblant-')) && Array.isArray(o.userData.clearings)) found = o.userData.clearings;
      });
      return found as { x: number }[] | undefined;
    };
    expect(clearings(built)?.length).toBeGreaterThan(50);
    expect(clearings(baked)).toEqual(clearings(built));
  });
});
