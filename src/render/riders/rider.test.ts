import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { BIKE_NODE, REGION } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';
import { STRADDLE_CRANK, solveStraddlePose } from './garage-pose';
import { poseTable, readBikeFit, Rider } from './rider';
import { SKELETON } from './rider-pose';

/** Un vélo et un avatar réduits à leurs nœuds, aux points d'appui de bike.glb. */
function assets(): RiderAssets {
  const bike = new THREE.Group();
  // Le vélo de route : sans les appuis des prolongateurs.
  const at: Partial<Record<keyof typeof BIKE_NODE, [number, number, number]>> = {
    frontWheel: [0, 0.34, 0.6],
    rearWheel: [0, 0.34, -0.4],
    crankset: [0, 0.27, 0],
    pedalL: [0.1, 0.27 - 0.1725, 0],
    pedalR: [-0.1, 0.27 + 0.1725, 0],
    saddle: [0, 0.9666, -0.266],
    hoodL: [0.205, 0.892, 0.588],
    hoodR: [-0.205, 0.892, 0.588],
  };
  for (const [key, position] of Object.entries(at)) {
    const o = new THREE.Object3D();
    o.name = BIKE_NODE[key as keyof typeof BIKE_NODE];
    o.position.set(...position);
    bike.add(o);
  }
  const avatar = new THREE.Group();
  for (const b of SKELETON) {
    const o = new THREE.Object3D();
    o.name = b.bone;
    avatar.add(o);
  }
  return { bike, avatar };
}

const bones = (r: Rider) => SKELETON.map((b) => r.group.getObjectByName(b.bone)!.quaternion.toArray());

describe('cycliste de la route, pied à terre', () => {
  const a = assets();

  it('il ne pédale pas et prend la pose pied à terre du garage ; relevé, il repédale', () => {
    const r = new Rider(a);
    r.animate(0.5, 90, 0, false, 1);
    expect(r.crankAngle).toBeCloseTo(STRADDLE_CRANK, 9);
    const straddle = poseTable([solveStraddlePose(readBikeFit(a.bike))]);
    bones(r).forEach((q, i) => q.forEach((v, k) => expect(v).toBeCloseTo(straddle.quats[i * 4 + k]!, 5)));
    const root = r.group.getObjectByName(SKELETON[0].bone)!.position;
    expect(root.y).toBeCloseTo(straddle.roots[1]!, 5);
    r.animate(0.5, 90, 3, false, 0);
    expect(r.crankAngle).not.toBeCloseTo(STRADDLE_CRANK, 3);
  });
});

/** Nombre d'objets nommés `name` sous `root`. */
const count = (root: THREE.Object3D, name: string) => {
  let n = 0;
  root.traverse((o) => void (o.name === name && n++));
  return n;
};

describe('changer de personnage', () => {
  it('le cycliste prend l’autre modèle sur place : même groupe, même matière, l’ancien retiré, le nouveau animé', () => {
    const a = assets();
    const r = new Rider(a);
    const { group, material } = r;
    const before = r.group.getObjectByName(SKELETON[0].bone)!;
    const next = assets().avatar;
    r.setAvatar(next);
    expect(r.group).toBe(group);
    expect(r.material).toBe(material);
    expect(count(r.group, SKELETON[0].bone)).toBe(1);
    const root = r.group.getObjectByName(SKELETON[0].bone)!;
    expect(root).not.toBe(before);
    expect(root.position.y).toBeGreaterThan(0.5); // posé sur la selle dès le changement
    const q = r.group.getObjectByName('thigh_l')!.quaternion.clone();
    r.animate(0.2, 90, 5);
    expect(r.group.getObjectByName('thigh_l')!.quaternion.equals(q)).toBe(false);
    expect(next.getObjectByName(SKELETON[0].bone)!.position.y).toBe(0); // le modèle partagé n'est pas touché
  });
});

/** Les mêmes modèles, avec un maillage à squelette d'un triangle de maillot sur le buste : de quoi recevoir l'écusson. */
function skinned(): RiderAssets {
  const a = assets();
  const bones = SKELETON.map((b) => a.avatar.getObjectByName(b.bone) as THREE.Bone);
  const chest = SKELETON.findIndex((b) => b.bone === 'chest');
  const g = new THREE.BufferGeometry();
  const set = (name: string, size: number, values: number[]) => g.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  set('position', 3, [-0.05, 0.05, 0, 0.05, 0.05, 0, 0, 0.12, 0]);
  set('normal', 3, [0, 0, 1, 0, 0, 1, 0, 0, 1]);
  set('_region', 1, [REGION.jersey, REGION.jersey, REGION.jersey]);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 1, 2].flatMap(() => [chest, 0, 0, 0]), 4));
  set('skinWeight', 4, [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  g.setIndex([0, 1, 2]);
  const body = new THREE.SkinnedMesh(g);
  body.name = 'corps';
  a.avatar.add(body);
  body.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  return a;
}

/** L'écusson posé sur le personnage : le maillage à squelette qui n'est pas le corps. */
function decalOf(r: Rider): THREE.SkinnedMesh[] {
  const out: THREE.SkinnedMesh[] = [];
  r.group.traverse((o) => void ((o as THREE.SkinnedMesh).isSkinnedMesh && o.name !== 'corps' && out.push(o as THREE.SkinnedMesh)));
  return out;
}

describe('jeter un coureur', () => {
  it('libère sa matière et celle de l’écusson, et garde la géométrie partagée', () => {
    const a = skinned();
    const r = new Rider(a);
    const other = new Rider(a);
    const [decal] = decalOf(r);
    expect(decalOf(other)[0]!.geometry).toBe(decal!.geometry);
    const freed = { body: vi.fn(), logo: vi.fn(), geometry: vi.fn() };
    r.material.addEventListener('dispose', freed.body);
    (decal!.material as THREE.Material).addEventListener('dispose', freed.logo);
    decal!.geometry.addEventListener('dispose', freed.geometry);
    r.dispose();
    expect(freed.body).toHaveBeenCalledTimes(1);
    expect(freed.logo).toHaveBeenCalledTimes(1);
    expect(freed.geometry).not.toHaveBeenCalled();
    expect(decalOf(r)).toEqual([]);
  });

  it('changer de personnage libère l’écusson précédent', () => {
    const r = new Rider(skinned());
    const [before] = decalOf(r);
    const freed = vi.fn();
    (before!.material as THREE.Material).addEventListener('dispose', freed);
    r.setAvatar(skinned().avatar);
    expect(freed).toHaveBeenCalledTimes(1);
    expect(before!.parent).toBeNull();
    expect(decalOf(r)).toHaveLength(1);
  });
});
