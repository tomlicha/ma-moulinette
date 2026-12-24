import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { BIKE_NODE, REGION } from '../core/asset-contract';
import { showBikeOptions } from '../core/bike-options';
import { lightBikeModel, lightRiderAssets, lightRunnerModel } from './light-assets';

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

  it('garde la casquette entière : allégée, les cheveux passaient au travers', async () => {
    const full = capped();
    const light = await lightRunnerModel(full);
    const [was, is] = [meshOf(full).geometry, meshOf(light).geometry];
    // Ses triangles d'un seul tenant (hors du raccord, où un sommet de casquette touche l'autre zone) sont tous là.
    expect(inZone(is, REGION.helmet)).toBeGreaterThan(inZone(was, REGION.helmet) * 0.97);
    expect(inZone(is, 2)).toBeLessThan(inZone(was, 2) * 0.3);
  });
});

describe('lightBikeModel : le vélo de triathlon', () => {
  const mesh = (name: string) => Object.assign(body(), { name });
  /** Comme bike-tri.glb : chaque roue est un groupe, son pneu et ce qui change avec la tenue dessous. */
  function triBike(): THREE.Group {
    const wheel = (name: string, z: number, ...parts: string[]) => {
      const g = new THREE.Group();
      g.name = name;
      g.position.set(0, 0.34, z);
      g.add(...parts.map(mesh));
      return g;
    };
    return new THREE.Group().add(
      mesh('frame'),
      wheel(BIKE_NODE.frontWheel, 0.6, 'wheel_front_body', BIKE_NODE.frontSpokes, BIKE_NODE.frontBatons),
      wheel(BIKE_NODE.rearWheel, -0.4, 'wheel_rear_body', BIKE_NODE.rearSpokes, BIKE_NODE.rearDisc),
      mesh(BIKE_NODE.rearBottle),
      mesh(BIKE_NODE.frontBottle),
    );
  }

  it('fond le cadre et les pneus en une pièce, et garde sous chaque roue ce qui change avec la tenue', async () => {
    const full = triBike();
    const light = await lightBikeModel(full);
    const meshes: string[] = [];
    light.traverse((o) => void ((o as THREE.Mesh).isMesh && meshes.push(o.name)));
    expect(meshes.sort()).toEqual(
      ['frame', BIKE_NODE.frontSpokes, BIKE_NODE.frontBatons, BIKE_NODE.rearSpokes, BIKE_NODE.rearDisc, BIKE_NODE.frontBottle, BIKE_NODE.rearBottle].sort(),
    );
    light.traverse((o) => expect(o.userData.noShadow).toBe(true));
    expect(light.getObjectByName(BIKE_NODE.rearDisc)!.parent!.name).toBe(BIKE_NODE.rearWheel);
    expect(light.getObjectByName(BIKE_NODE.frontWheel)!.position.y).toBeCloseTo(0.34);
    // La pièce fondue va d'un pneu à l'autre.
    const frame = new THREE.Box3().setFromObject(light.getObjectByName('frame')!);
    expect(frame.max.z).toBeCloseTo(1.1, 1);
    expect(frame.min.z).toBeCloseTo(-0.9, 1);
    showBikeOptions(light, { disc: true });
    expect(light.getObjectByName(BIKE_NODE.rearDisc)!.visible).toBe(true);
    expect(light.getObjectByName(BIKE_NODE.rearSpokes)!.visible).toBe(false);
    expect(full.getObjectByName('wheel_front_body')).toBeDefined(); // le complet n'est pas touché
  });
});
