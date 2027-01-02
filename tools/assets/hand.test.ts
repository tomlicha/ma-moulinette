import { Triangle, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { aimBasis, BIND_CRANK, HAND_MESH, SKELETON, solvePose, solveTorsoAngle, type Pose } from '../../src/render/riders/rider-pose.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { BIKE_FIT, HOOD_X, hoodDistance } from './bike.ts';
import { armTube } from './avatar.ts';
import { addHand, clipForearm, wristAcross, type HandGrip } from './hand.ts';
import { MeshBuilder } from './mesh.ts';
import { Body, Tube, type Shape } from './sdf.ts';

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

  it('le poignet reste droit, dans le prolongement de l’avant-bras, comme sur les photos de course', () => {
    const wrist = v(pose.joints.wrist_l);
    const forearmDir = wrist.clone().sub(v(pose.joints.elbow_l));
    const bend = (forearmDir.angleTo(hand.knuckles.clone().sub(wrist)) * 180) / Math.PI;
    expect(bend).toBeLessThan(12);
  });

  it('HAND_MESH.hood décrit bien cette main dans le repère de son os', () => {
    const dir = (a: string, c: string) => v(pose.joints[c as 'knuckle_l']).sub(v(pose.joints[a as 'wrist_l']));
    const bone = aimBasis(dir('wrist_l', 'knuckle_l'), { x: 1, y: 0, z: 0 });
    for (const [axis, described] of [[hand.frame.F, HAND_MESH.hood.ahead], [hand.frame.B, HAND_MESH.hood.back], [hand.frame.W, HAND_MESH.hood.across]] as const) {
      const local = new Vector3(axis.dot(v(bone.x)), axis.dot(v(bone.y)), axis.dot(v(bone.z)));
      expect(local.distanceTo(v(described))).toBeLessThan(0.01);
    }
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
    // Les trois derniers doigts se referment par le flanc extérieur et finissent sous la cocotte : une main refermée.
    for (const t of hand.tips.slice(1)) expect(t.x).toBeLessThan(HOOD_X + 0.01);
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

describe('gant sans relief : la même surface sert de main nue', async () => {
  const pose = solveBindPose();
  const gloved = new MeshBuilder();
  const bare = new MeshBuilder();
  await addHand(gloved, pose, 'l', 1, boneIndex, forearm(pose), { glove: true, grip: 'relaxed' });
  await addHand(bare, pose, 'l', 1, boneIndex, forearm(pose), { glove: false, grip: 'relaxed' });

  it('la paume et les doigts gantés ne sont pas épaissis : au vestiaire, « Mains nues » ne montre aucun rebord', () => {
    const verts = points(bare);
    const tris = Array.from({ length: bare.indices.length / 3 }, (_, i) => new Triangle(...([0, 1, 2].map((k) => verts[bare.indices[i * 3 + k]!]!) as [Vector3, Vector3, Vector3])));
    const near = new Vector3();
    const ps = points(gloved);
    const gaps = ps
      .filter((_, i) => gloved.regions[i] === REGION.glove)
      .map((p) => Math.min(...tris.map((t) => t.closestPointToPoint(p, near).distanceTo(p))))
      .sort((a, b) => a - b);
    expect(gaps[Math.floor(gaps.length / 2)]!).toBeLessThan(0.0003);
  });
});

describe('manchette du bras', () => {
  it('pas de bourrelet au poignet du cycliste : la peau file droit de l’avant-bras à la main', () => {
    const pose = solveBindPose();
    const gloved = armTube(pose, 'l', 1, false);
    const nude = armTube(pose, 'l', 1, true);
    for (let s = 0.4; s < 0.65; s += 0.002) for (let th = 0; th < 6.2; th += 0.7) expect(gloved.radius(s, th)).toBeCloseTo(nude.radius(s, th), 6);
  });
});

describe('poignet dans le plan de la main', () => {
  const half = (arm: Shape, from: Vector3, dir: Vector3) => {
    let r = 0;
    while (r < 0.06 && arm.sdf(from.x + dir.x * r, from.y + dir.y * r, from.z + dir.z * r) < 0) r += 0.0002;
    return r;
  };
  const cases: [HandGrip, Pose][] = [['relaxed', solveBindPose()], ['hood', solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT))]];

  it.each(cases)('au poignet, l’avant-bras est plus large en travers de la main qu’épais (%s)', (grip, pose) => {
    const tube = new Tube(armTube(pose, 'l', 1, false, undefined, grip));
    const arm = new Body([tube], ([d]) => d!);
    const wrist = v(pose.joints.wrist_l);
    const along = wrist.clone().sub(v(pose.joints.elbow_l)).normalize();
    const at = wrist.clone().addScaledVector(along, -0.02);
    const across = wristAcross(pose, 'l', 1, grip);
    across.addScaledVector(along, -across.dot(along)).normalize();
    const thick = along.clone().cross(across).normalize();
    const width = half(arm, at, across) + half(arm, at, across.clone().negate());
    const depth = half(arm, at, thick) + half(arm, at, thick.clone().negate());
    expect(width / depth).toBeGreaterThan(1.25);
    expect(width).toBeLessThan(0.062);
    expect(depth).toBeGreaterThan(0.036);
  });
});
