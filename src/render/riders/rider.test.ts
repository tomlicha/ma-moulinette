import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { BIKE_NODE } from '../core/asset-contract';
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

describe('balancier du bassin', () => {
  const a = assets();
  const rootX = (r: Rider) => r.group.getObjectByName(SKELETON[0].bone)!.position.x;
  /** Le plus grand déport latéral du bassin sur `seconds` s de route. */
  const widest = (r: Rider, seconds: number, cadence: number, effort?: number) => {
    let out = 0;
    for (let i = 0; i < seconds * 60; i++) {
      r.animate(1 / 60, cadence, 8, false, 0, effort);
      out = Math.max(out, Math.abs(rootX(r)));
    }
    return out;
  };

  it('il se balance en pédalant, plus fort quand il appuie, et se remet d’aplomb en roue libre', () => {
    const r = new Rider(a);
    const easy = widest(r, 3, 90, 0.6);
    expect(easy).toBeGreaterThan(0.003);
    expect(widest(r, 3, 90, 1)).toBeGreaterThan(easy * 1.3);
    widest(r, 2, 0);
    expect(widest(r, 1, 0)).toBeLessThan(1e-4);
  });

  it('l’ampleur varie d’un coup de pédale à l’autre, et pas au même pas d’un coureur à l’autre', () => {
    const [r, other] = [new Rider(a), new Rider(a)];
    widest(r, 2, 90, 1);
    widest(other, 2, 90, 1);
    // 90 tr/min à 60 images par seconde : un tour de pédalier toutes les 40 images.
    const peaks = (rider: Rider) => Array.from({ length: 30 }, () => widest(rider, 40 / 60, 90, 1));
    const [mine, theirs] = [peaks(r), peaks(other)];
    expect(Math.max(...mine) / Math.min(...mine)).toBeGreaterThan(1.15);
    expect(Math.min(...mine)).toBeGreaterThan(Math.max(...mine) * 0.65);
    expect(Math.max(...mine)).toBeLessThan(0.008);
    expect(Math.max(...mine.map((v, i) => Math.abs(v - theirs[i]!)))).toBeGreaterThan(0.0004);
    expect(r.swayAmount).toBeCloseTo(1, 5);
  });

  it('pied à terre, il est d’aplomb', () => {
    const r = new Rider(a);
    widest(r, 1, 90);
    r.animate(0.5, 90, 0, false, 1);
    expect(rootX(r)).toBeCloseTo(0, 6);
  });
});

describe('danseuse', () => {
  const a = assets();
  /** Le plus grand angle du vélo et de son cycliste sur `seconds` s, en radians. */
  const lean = (r: Rider, seconds: number, cadence: number, standing: boolean, effort = 1) => {
    let out = 0;
    for (let i = 0; i < seconds * 60; i++) {
      r.animate(1 / 60, cadence, 8, standing, 0, effort);
      out = Math.max(out, Math.abs(r.group.children[0]!.rotation.z));
    }
    return out;
  };

  it('il se lève en douceur, couche son vélo, puis se rassoit vélo droit', () => {
    const r = new Rider(a);
    expect(lean(r, 1, 90, false)).toBe(0);
    r.animate(0.1, 90, 8, true, 0, 1);
    expect(r.standAmount).toBeGreaterThan(0);
    expect(r.standAmount).toBeLessThan(0.5);
    const full = lean(r, 4, 90, true);
    expect(r.standAmount).toBe(1);
    expect(full).toBeGreaterThan((5 * Math.PI) / 180);
    lean(r, 2, 90, false);
    expect(r.standAmount).toBe(0);
    expect(lean(r, 1, 90, false)).toBe(0);
  });

  it('d’un coup de pédale à l’autre, le vélo ne se couche pas autant, sans jamais sauter', () => {
    const r = new Rider(a);
    lean(r, 3, 90, true);
    // 90 tr/min à 60 images par seconde : un coup de pédale toutes les 20 images.
    const strokes = Array.from({ length: 30 }, () => lean(r, 20 / 60, 90, true));
    expect(Math.max(...strokes) - Math.min(...strokes)).toBeGreaterThan((1.2 * Math.PI) / 180);
    expect(Math.min(...strokes)).toBeGreaterThan((4.5 * Math.PI) / 180);
    let before = r.group.children[0]!.rotation.z;
    for (let i = 0; i < 600; i++) {
      r.animate(1 / 60, 90, 8, true, 0, 1);
      const now = r.group.children[0]!.rotation.z;
      expect(Math.abs(now - before)).toBeLessThan((3 * Math.PI) / 180);
      before = now;
    }
  });

  it('le vélo se couche moins quand il appuie moins, et pas du tout sans pédaler', () => {
    const [hard, easy, idle] = [new Rider(a), new Rider(a), new Rider(a)];
    for (const r of [hard, easy, idle]) lean(r, 2, 90, true);
    expect(lean(easy, 4, 90, true, 0.6)).toBeLessThan(lean(hard, 4, 90, true, 1));
    lean(idle, 2, 0, true, 0);
    expect(lean(idle, 1, 0, true, 0)).toBe(0);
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
