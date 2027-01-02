import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { REGION } from '../core/asset-contract';
import { lightRiderAssets, lightRunnerModel } from './light-assets';

/** Une sphère dense, en deux zones (haut et bas), comme un corps du modèle. */
function body(): THREE.Mesh {
  const g = new THREE.SphereGeometry(0.5, 96, 64);
  const p = g.getAttribute('position');
  const region = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) region[i] = p.getY(i) > 0 ? 1 : 2;
  g.setAttribute('_region', new THREE.BufferAttribute(region, 1));
  const mesh = new THREE.Mesh(g);
  mesh.name = 'body';
  return mesh;
}

const meshOf = (g: THREE.Group) => g.getObjectByName('body') as THREE.Mesh;

describe('lightRiderAssets', () => {
  it('rend des modèles bien plus légers, sur les mêmes sommets, sans toucher aux modèles complets', async () => {
    const full = { bike: new THREE.Group().add(body()), avatar: new THREE.Group().add(body()) };
    const before = meshOf(full.avatar).geometry.index!.count;
    const light = await lightRiderAssets(full);
    for (const key of ['bike', 'avatar'] as const) {
      const g = meshOf(light[key]).geometry;
      expect(g.index!.count).toBeLessThan(before * 0.25);
      expect(g.index!.count).toBeGreaterThan(0);
      expect(g.getAttribute('position')).toBe(meshOf(full[key]).geometry.getAttribute('position'));
    }
    expect(meshOf(full.avatar).geometry.index!.count).toBe(before);
  });

  it('dessine le vélo en une pièce pour le cadre et les roues, gardées comme repères, sans ombre', async () => {
    const part = (name: string, z: number) => {
      const m = body();
      m.name = name;
      m.position.set(0, 0.34, z);
      return m;
    };
    const full = { bike: new THREE.Group().add(part('frame', 0), part('wheel_front', 0.6), part('wheel_rear', -0.4)), avatar: new THREE.Group() };
    const { bike } = await lightRiderAssets(full);
    const meshes: THREE.Object3D[] = [];
    bike.traverse((o) => void ((o as THREE.Mesh).isMesh && meshes.push(o)));
    expect(meshes.map((m) => m.name)).toEqual(['frame']);
    expect(meshes[0]!.userData.noShadow).toBe(true);
    for (const name of ['wheel_front', 'wheel_rear']) expect(bike.getObjectByName(name)!.position.y).toBeCloseTo(0.34);
    const box = new THREE.Box3().setFromObject(bike);
    expect(box.max.z).toBeCloseTo(1.1, 1); // la roue avant est restée à l'avant
    expect(box.min.z).toBeCloseTo(-0.9, 1);
  });
});

describe('lightRunnerModel : le coureur à pied', () => {
  /** Triangles de la géométrie dont le premier sommet est de la zone `zone`. */
  const inZone = (g: THREE.BufferGeometry, zone: number) => {
    let n = 0;
    for (let t = 0; t < g.index!.count; t += 3) if (g.getAttribute('_region').getX(g.index!.getX(t)) === zone) n++;
    return n;
  };
  /** Une sphère dense dont le haut est la casquette. */
  function capped(): THREE.Group {
    const mesh = body();
    const region = mesh.geometry.getAttribute('_region') as THREE.BufferAttribute;
    for (let i = 0; i < region.count; i++) if (region.getX(i) === 1) region.setX(i, REGION.helmet);
    return new THREE.Group().add(mesh);
  }

  it('rend un coureur bien plus léger, sur les mêmes sommets, sans toucher au complet', async () => {
    const full = new THREE.Group().add(body());
    const before = meshOf(full).geometry.index!.count;
    const light = await lightRunnerModel(full);
    expect(light).not.toBe(full);
    expect(meshOf(light).geometry.index!.count).toBeLessThan(before * 0.3);
    expect(meshOf(light).geometry.getAttribute('position')).toBe(meshOf(full).geometry.getAttribute('position'));
    expect(meshOf(full).geometry.index!.count).toBe(before);
  });

  /** Des mèches (des rubans détachés) au-dessus d'une calotte, de la zone des cheveux. */
  function haired(): THREE.Group {
    const zoned = (g: THREE.BufferGeometry) => {
      g.setAttribute('_region', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(REGION.hair), 1));
      return g;
    };
    const scalp = zoned(new THREE.SphereGeometry(0.1, 24, 16).translate(0, 1, 0));
    const strands = Array.from({ length: 50 }, (_, i) => zoned(new THREE.PlaneGeometry(0.005, 0.04, 1, 3).translate(Math.cos(i) / 8, 1.12, Math.sin(i) / 8)));
    const mesh = new THREE.Mesh(mergeGeometries([scalp, ...strands])!);
    mesh.name = 'body';
    return new THREE.Group().add(mesh);
  }

  it('retire les mèches et garde la calotte : de loin, elle porte la coupe', async () => {
    const full = haired();
    const light = await lightRunnerModel(full);
    const g = meshOf(light).geometry;
    const heights = Array.from(g.index!.array, (v) => g.getAttribute('position').getY(v));
    expect(heights.length).toBeGreaterThan(0);
    // Les mèches sont toutes au-dessus de 1,1 : aucune n'est plus dessinée.
    expect(Math.max(...heights)).toBeLessThan(1.101);
  });

  it('allège la casquette sans la déformer : les cheveux passeraient au travers', async () => {
    const full = capped();
    const light = await lightRunnerModel(full);
    const [was, is] = [meshOf(full).geometry, meshOf(light).geometry];
    expect(inZone(is, REGION.helmet)).toBeGreaterThan(0);
    expect(inZone(is, REGION.helmet)).toBeLessThan(inZone(was, REGION.helmet) * 0.6);
    const p = is.getAttribute('position');
    for (let t = 0; t < is.index!.count; t += 3) {
      const ids = [0, 1, 2].map((k) => is.index!.getX(t + k));
      if (is.getAttribute('_region').getX(ids[0]!) !== REGION.helmet) continue;
      const mid = ids.reduce((sum, v) => sum.add(new THREE.Vector3().fromBufferAttribute(p, v)), new THREE.Vector3()).divideScalar(3);
      expect(mid.length()).toBeGreaterThan(0.49);
    }
  });

  it('garde l’écusson de la casquette', async () => {
    const full = capped();
    const region = meshOf(full).geometry.getAttribute('_region') as THREE.BufferAttribute;
    for (let i = 0; i < region.count; i++) if (region.getX(i) === REGION.helmet) region.setX(i, REGION.badge);
    const light = await lightRunnerModel(full);
    expect(inZone(meshOf(light).geometry, REGION.badge)).toBeGreaterThan(0);
  });
});
