import * as THREE from 'three/webgpu';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { REGION } from '../core/asset-contract';
import { preloadLogo } from './chest-logo';
import { SKELETON } from './rider-pose';
import { RUN_SPEEDS } from './run-pose';
import { Runner, runnerSteps, SOLE_DROP } from './runner';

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

/** Les os en squelette et un maillage sur le buste : de quoi recevoir l'écusson. */
function printable() {
  const g = fakeAvatar();
  const bones = SKELETON.map((b) => g.getObjectByName(b.bone) as THREE.Bone);
  const chest = SKELETON.findIndex((b) => b.bone === 'chest');
  const geometry = new THREE.BufferGeometry();
  const set = (name: string, size: number, values: number[]) => geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  set('position', 3, [-0.05, 0.05, 0, 0.05, 0.05, 0, 0, 0.12, 0]);
  set('normal', 3, [0, 0, 1, 0, 0, 1, 0, 0, 1]);
  set('_region', 1, [REGION.jersey, REGION.jersey, REGION.jersey]);
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 1, 2].flatMap(() => [chest, 0, 0, 0]), 4));
  set('skinWeight', 4, [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  geometry.setIndex([0, 1, 2]);
  const body = new THREE.SkinnedMesh(geometry);
  g.add(body);
  body.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  return g;
}

describe('l’écusson du coureur à pied', () => {
  beforeAll(async () => {
    const load = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture() as THREE.Texture<HTMLImageElement>);
    await preloadLogo('crest');
    load.mockRestore();
  });

  /** Les maillages à squelette sous le coureur : le corps, puis l'écusson. */
  const skinned = (r: Runner) => {
    const found: THREE.SkinnedMesh[] = [];
    r.group.traverse((o) => void ((o as THREE.SkinnedMesh).isSkinnedMesh && found.push(o as THREE.SkinnedMesh)));
    return found;
  };
  const shown = (o: THREE.Object3D) => {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };

  it('changer de personnage libère l’ancien écusson', () => {
    const r = new Runner(printable(), { logo: 'crest' });
    const badge = skinned(r)[1]!;
    const freed = vi.fn();
    (badge.material as THREE.Material).addEventListener('dispose', freed);
    r.setAvatar(printable());
    expect(freed).toHaveBeenCalledTimes(1);
    expect(skinned(r)).toHaveLength(2);
  });

  it('dispose libère l’écusson et la matière, pas le modèle partagé', () => {
    const source = printable();
    const r = new Runner(source, { logo: 'crest' });
    const badge = skinned(r)[1]!;
    const freed: string[] = [];
    (badge.material as THREE.Material).addEventListener('dispose', () => freed.push('écusson'));
    r.material.addEventListener('dispose', () => freed.push('matière'));
    (skinned(r)[0]!.geometry as THREE.BufferGeometry).addEventListener('dispose', () => freed.push('modèle'));
    r.dispose();
    expect(freed).toEqual(['écusson', 'matière']);
    expect(skinned(r)).toHaveLength(1);
  });

  it('dit si son dessin est à l’écran : pas sans écusson, ni caché', () => {
    const r = new Runner(printable());
    expect(r.printVisible).toBe(false);
    r.material.paint({ logo: 'crest' });
    expect(r.printVisible).toBe(true);
    r.showPrints(false);
    expect(r.printVisible).toBe(false);
  });

  it('avec `prepare`, l’écusson attend d’être compilé ; caché, il le reste même après un changement de personnage', async () => {
    let compiled!: () => void;
    const prepare = vi.fn(() => new Promise<void>((done) => (compiled = done)));
    const r = new Runner(printable(), { logo: 'crest' }, prepare);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(shown(skinned(r)[1]!)).toBe(false);
    compiled();
    await new Promise((done) => setTimeout(done));
    expect(shown(skinned(r)[1]!)).toBe(true);
    r.showPrints(false);
    expect(shown(skinned(r)[1]!)).toBe(false);
    r.setAvatar(printable());
    compiled();
    await new Promise((done) => setTimeout(done));
    expect(shown(skinned(r)[1]!)).toBe(false);
  });
});

describe('préparer le premier coureur par étapes', () => {
  it('une étape par table de poses et par dessin ; le coureur fait ensuite n’a plus rien à calculer', () => {
    const source = printable();
    const steps = runnerSteps(source);
    let count = 0;
    while (!steps.next().done) count++;
    // Les allures de course, la marche, l'arrêt, et l'écusson du seul maillage.
    expect(count).toBe(RUN_SPEEDS.length + 3);
    const geometry = (source.children.find((o) => (o as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh).geometry;
    const read = vi.spyOn(geometry, 'getAttribute');
    const ready = new Runner(source);
    expect(read.mock.calls.map(([name]) => name)).not.toContain('position');
    expect(bones(ready)).toEqual(bones(new Runner(printable())));
  });
});
