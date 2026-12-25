import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { BIND_CRANK, SKELETON, solvePose, solveTorsoAngle, type Pose } from '../../src/render/riders/rider-pose.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { BIKE_FIT, HOOD_X, hoodDistance } from './bike.ts';
import { addHand, clipForearm } from './hand.ts';
import { MeshBuilder } from './mesh.ts';
import type { Shape } from './sdf.ts';

const boneIndex = (name: string) => SKELETON.findIndex((b) => b.bone === name);
const v = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);

/** Un avant-bras en capsule, du coude au poignet et un peu au-delà : de quoi essayer le raccord. */
function forearm(pose: Pose): Shape {
  const a = v(pose.joints.elbow_l);
  const ab = v(pose.joints.wrist_l).sub(a);
  return {
    sdf: (x, y, z) => {
      const p = new Vector3(x, y, z).sub(a);
      const t = Math.min(1.1, Math.max(0, p.dot(ab) / ab.lengthSq()));
      return p.sub(ab.clone().multiplyScalar(t)).length() - 0.024;
    },
    regionAt: () => REGION.skin,
    skinAt: () => ({ joints: [0], weights: [1] }),
  };
}

const points = (b: MeshBuilder) => Array.from({ length: b.positions.length / 3 }, (_, i) => new Vector3().fromArray(b.positions, i * 3));

describe('main sur la cocotte', async () => {
  const pose = solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT));
  const b = new MeshBuilder();
  const hand = await addHand(b, pose, 'l', 1, boneIndex, forearm(pose), { glove: true, grip: 'hood' });
  const hood = hoodDistance(1);
  const depth = points(b).map((p) => hood(p));

  it('le poignet reste dans le prolongement de l’avant-bras, à peine cassé', () => {
    const wrist = v(pose.joints.wrist_l);
    const forearmDir = wrist.clone().sub(v(pose.joints.elbow_l));
    const bend = (forearmDir.angleTo(hand.knuckles.clone().sub(wrist)) * 180) / Math.PI;
    expect(bend).toBeLessThan(40);
  });

  it('quatre doigts bien séparés', () => {
    expect(hand.tips).toHaveLength(4);
    for (let i = 1; i < 4; i++) expect(hand.tips[i]!.distanceTo(hand.tips[i - 1]!)).toBeGreaterThanOrEqual(0.012);
  });

  it('la main tient la cocotte sans y entrer', () => {
    // Serrée : la pulpe s'écrase un peu (moins de 3 mm), sans traverser, et la peau touche.
    expect(Math.min(...depth)).toBeGreaterThan(-0.003);
    expect(depth.filter((d) => d < 0.001).length).toBeGreaterThan(30);
  });

  it('chaque doigt et le pouce viennent au contact, au lieu de flotter', () => {
    // Le bout d'un doigt est le centre de sa pulpe : à moins d'un rayon et demi de la cocotte, il la touche.
    for (const t of hand.tips) expect(hood(t)).toBeLessThan(0.014);
    expect(hood(hand.thumbTip)).toBeLessThan(0.014);
  });

  it('la main enserre la cocotte : les jointures dehors, les doigts repassés dessous, le pouce côté intérieur', () => {
    expect(hand.knuckles.x).toBeGreaterThan(HOOD_X + 0.02);
    // Les trois derniers doigts finissent sous la cocotte, revenus vers l'intérieur : une main refermée.
    for (const t of hand.tips.slice(1)) expect(t.x).toBeLessThan(HOOD_X);
    expect(hand.thumbTip.x).toBeLessThan(HOOD_X);
  });

  it('les doigts s’enroulent sous les jointures, l’index jusqu’au bec', () => {
    for (const t of hand.tips) expect(t.y).toBeLessThan(hand.knuckles.y);
    expect(hand.tips[0]!.z).toBeGreaterThan(0.64);
  });

  it('gant court : paume gantée, bouts des doigts nus', () => {
    expect(new Set(b.regions)).toContain(REGION.glove);
    const ps = points(b);
    for (const t of hand.tips) {
      const near = ps.map((p, i) => [p.distanceTo(t), b.regions[i]!] as const).sort((x, y) => x[0] - y[0])[0]!;
      expect(near[1]).toBe(REGION.skin);
    }
  });

  it('reste légère : moins de 3 500 triangles par main', () => {
    expect(b.triangleCount).toBeLessThan(3500);
  });
});

describe('main au repos (coureur à pied)', async () => {
  const pose = solveBindPose();
  const b = new MeshBuilder();
  const hand = await addHand(b, pose, 'l', 1, boneIndex, forearm(pose), { glove: false, grip: 'relaxed' });

  it('quatre doigts bien séparés, le pouce à part', () => {
    for (let i = 1; i < 4; i++) expect(hand.tips[i]!.distanceTo(hand.tips[i - 1]!)).toBeGreaterThanOrEqual(0.012);
    for (const t of hand.tips) expect(t.distanceTo(hand.thumbTip)).toBeGreaterThan(0.03);
  });

  it('le petit doigt est plus enroulé que l’index', () => {
    // Plus un doigt s'enroule, plus son bout revient vers la paume.
    const reach = (i: number) => hand.tips[i]!.distanceTo(hand.joints[i]![0]!);
    expect(reach(3) / 0.075).toBeLessThan(reach(0) / 0.089);
  });

  it('main nue : pas de gant', () => {
    expect(new Set(b.regions)).not.toContain(REGION.glove);
  });

  it('proportions d’une vraie main : 19 cm du poignet au bout du majeur, 8 à 9 cm de large', () => {
    const wrist = v(pose.joints.wrist_l);
    const length = hand.joints[1]!.reduce((n, p, i, all) => n + (i ? p.distanceTo(all[i - 1]!) : p.distanceTo(wrist)), 0) + 0.008;
    expect(length).toBeGreaterThan(0.18);
    expect(length).toBeLessThan(0.2);
    expect(hand.joints[0]![0]!.distanceTo(hand.joints[3]![0]!) + 0.019).toBeGreaterThan(0.07);
  });

  it('reste légère : moins de 3 500 triangles par main', () => {
    expect(b.triangleCount).toBeLessThan(3500);
    expect(b.triangleCount).toBeGreaterThan(1000);
  });
});

describe('raccord au poignet', () => {
  it('l’avant-bras du corps s’arrête avant le poignet', () => {
    const pose = solveBindPose();
    const arm = forearm(pose);
    const clipped = clipForearm(arm, pose, 'l', 1);
    const w = v(pose.joints.wrist_l);
    expect(arm.sdf(w.x, w.y, w.z)).toBeLessThan(0);
    expect(clipped.sdf(w.x, w.y, w.z)).toBeGreaterThan(0);
  });
});
