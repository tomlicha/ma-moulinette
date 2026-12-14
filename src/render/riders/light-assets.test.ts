import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { lightRiderAssets } from './light-assets';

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
