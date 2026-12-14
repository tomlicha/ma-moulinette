import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { SKELETON } from './rider-pose';
import { Runner, SOLE_DROP } from './runner';

/** Un avatar réduit à ses os, nommés comme ceux de `runner.glb`. */
function fakeAvatar() {
  const g = new THREE.Group();
  for (const b of SKELETON) {
    const o = new THREE.Object3D();
    o.name = b.bone;
    g.add(o);
  }
  return g;
}

const bones = (r: Runner) => SKELETON.map((b) => r.group.getObjectByName(b.bone)!.quaternion.clone());
const thigh = (r: Runner) => r.group.getObjectByName('thigh_l')!.quaternion.clone();

describe('coureur 3D', () => {
  const source = fakeAvatar();

  it('à la même phase, sa foulée dépend de la vitesse', () => {
    const slow = new Runner(source);
    const fast = new Runner(source);
    slow.animate(0.2, 170, 'run', 2.5);
    fast.animate(0.2, 170, 'run', 5);
    expect(thigh(slow).angleTo(thigh(fast))).toBeGreaterThan(0.05);
  });

  it('l’avatar est remonté de la hauteur dont la semelle dépasse sous la cheville', () => {
    const avatar = new Runner(source).group.children[0]!;
    expect(avatar.position.y).toBe(SOLE_DROP);
  });

  it('à l’arrêt, la jambe garde l’allure d’avant pendant le fondu', () => {
    const r = new Runner(source);
    r.animate(2, 0, 'run', 5);
    const before = thigh(r);
    r.animate(0.01, 0, 'stand', 0);
    expect(thigh(r).angleTo(before)).toBeLessThan(0.1);
  });

  it('l’avant-bras est un peu raccourci, sans toucher au modèle partagé', () => {
    const avatar = fakeAvatar();
    for (const n of ['hand_l', 'hand_r']) avatar.getObjectByName(n)!.position.set(0, 0.27, 0);
    const r = new Runner(avatar);
    for (const n of ['hand_l', 'hand_r']) {
      expect(r.group.getObjectByName(n)!.position.y).toBeCloseTo(0.27 * 0.9, 6);
      expect(avatar.getObjectByName(n)!.position.y).toBeCloseTo(0.27, 6);
    }
  });

  it('en courant les épaules bougent sur le buste, à l’arrêt elles reviennent à leur place, modèle partagé intact', () => {
    const avatar = fakeAvatar();
    for (const n of ['upperarm_l', 'upperarm_r']) avatar.getObjectByName(n)!.position.set(0.17, 0.158, 0);
    const r = new Runner(avatar);
    const shoulder = () => r.group.getObjectByName('upperarm_l')!.position.clone();
    const rest = new THREE.Vector3(0.17, 0.158, 0);
    r.animate(2, 0, 'run', 3.5);
    const seen = Array.from({ length: 20 }, () => (r.animate(0.035, 170, 'run', 3.5), shoulder()));
    expect(Math.max(...seen.map((p) => p.distanceTo(rest)))).toBeGreaterThan(0.015);
    r.animate(2, 0, 'stand', 0);
    expect(shoulder().distanceTo(rest)).toBeLessThan(1e-6);
    expect(avatar.getObjectByName('upperarm_l')!.position.distanceTo(rest)).toBeLessThan(1e-9);
  });

  it('sans vitesse lisible, la pose reste entière', () => {
    const r = new Runner(source);
    r.animate(0.1, 0, 'run', NaN);
    for (const q of bones(r)) expect(q.toArray().every(Number.isFinite)).toBe(true);
  });
});

describe('changer de personnage', () => {
  it('le coureur prend l’autre modèle sur place, sans toucher au modèle partagé', () => {
    const r = new Runner(fakeAvatar());
    const { group, material } = r;
    const next = fakeAvatar();
    r.setAvatar(next);
    expect(r.group).toBe(group);
    expect(r.material).toBe(material);
    let roots = 0;
    r.group.traverse((o) => void (o.name === SKELETON[0].bone && roots++));
    expect(roots).toBe(1);
    const thighQ = r.group.getObjectByName('thigh_l')!.quaternion.clone();
    r.animate(0.2, 170, 'run', 3);
    expect(r.group.getObjectByName('thigh_l')!.quaternion.equals(thighQ)).toBe(false);
    expect(next.getObjectByName('hand_l')!.position.length()).toBe(0);
  });
});
