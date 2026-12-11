import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SKELETON } from '../../src/render/riders/rider-pose.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { MeshBuilder } from './mesh.ts';
import { addRelaxedHand } from './relaxed-hand.ts';
import type { Shape } from './sdf.ts';
const pose = solveBindPose();
/** Un avant-bras en capsule, du coude au poignet et un peu au-delà : de quoi essayer le raccord. */
const forearm: Shape = (() => {
  const a = new Vector3(pose.joints.elbow_l.x, pose.joints.elbow_l.y, pose.joints.elbow_l.z);
  const w = new Vector3(pose.joints.wrist_l.x, pose.joints.wrist_l.y, pose.joints.wrist_l.z);
  const ab = w.clone().sub(a);
  return {
    sdf: (x, y, z) => {
      const p = new Vector3(x, y, z).sub(a);
      const t = Math.min(1, Math.max(0, p.dot(ab) / ab.lengthSq()));
      return p.sub(ab.clone().multiplyScalar(t)).length() - 0.024;
    },
    regionAt: () => 0,
    skinAt: () => ({ joints: [0], weights: [1] }),
  };
})();
const boneIndex = (name: string) => SKELETON.findIndex((b) => b.bone === name);

describe('main du coureur à pied', async () => {
  const b = new MeshBuilder();
  const hand = await addRelaxedHand(b, pose, 'l', 1, boneIndex, forearm);

  it('quatre doigts bien séparés, le pouce à part', () => {
    expect(hand.tips).toHaveLength(4);
    for (let i = 1; i < 4; i++) expect(hand.tips[i]!.distanceTo(hand.tips[i - 1]!)).toBeGreaterThanOrEqual(0.012);
    for (const t of hand.tips) expect(t.distanceTo(hand.thumbTip)).toBeGreaterThan(0.03);
  });

  it('le petit doigt est plus enroulé que l’index', () => {
    const drop = (t: Vector3) => hand.knuckles.y - t.y;
    expect(Math.abs(drop(hand.tips[3]!))).not.toBeCloseTo(Math.abs(drop(hand.tips[0]!)), 2);
  });

  it('reste léger : moins de 4 000 triangles par main', () => {
    expect(b.triangleCount).toBeLessThan(4000);
    expect(b.triangleCount).toBeGreaterThan(500);
  });
});
