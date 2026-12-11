import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { BIND_CRANK, SKELETON, solvePose, solveTorsoAngle } from '../../src/render/riders/rider-pose.ts';
import { BIKE_FIT } from './bike.ts';
import { addHand, palmSpec } from './hand.ts';
import { MeshBuilder } from './mesh.ts';

const pose = solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT));
const boneIndex = (name: string) => SKELETON.findIndex((b) => b.bone === name);

function build(bare = false, onHood = true) {
  const b = new MeshBuilder();
  const out = addHand(b, pose, 'l', 1, boneIndex, { bare, onHood });
  return { b, ...out };
}
const points = (b: MeshBuilder) => Array.from({ length: b.positions.length / 3 }, (_, i) => new Vector3().fromArray(b.positions, i * 3));

describe('main sur la cocotte', () => {
  it('quatre doigts bien séparés', () => {
    const { tips } = build();
    expect(tips).toHaveLength(4);
    for (let i = 1; i < 4; i++) expect(tips[i]!.distanceTo(tips[i - 1]!)).toBeGreaterThanOrEqual(0.012);
  });

  it('les doigts passent par-dessus la cocotte et retombent devant', () => {
    const { tips, knuckles } = build();
    for (const t of tips) {
      expect(t.y).toBeLessThan(knuckles.y - 0.02);
      expect(t.z).toBeGreaterThan(knuckles.z);
    }
  });

  it('la paume repose sur la cocotte au lieu de l’avaler', () => {
    const spec = palmSpec(pose, 'l', 1, boneIndex, { bare: false, onHood: true });
    const [a, c] = spec.points as [Vector3, Vector3];
    const axis = c.clone().sub(a);
    const L = axis.length();
    axis.normalize();
    const back = spec.front.clone().addScaledVector(axis, -spec.front.dot(axis)).normalize();
    // Le dessous de la paume, entre la base et le bec de la cocotte, où son dessus est vers y = 0,9 m.
    const under = Array.from({ length: 40 }, (_, i) => (i / 39) * L)
      .map((s) => a.clone().addScaledVector(axis, s).addScaledVector(back, -spec.radius(s, Math.PI)))
      .filter((p) => p.z > 0.57 && p.z < 0.6);
    expect(under.length).toBeGreaterThan(0);
    for (const p of under) expect(p.y).toBeGreaterThanOrEqual(0.895);
    expect(spec.region(0.05, 0)).toBe(REGION.glove);
    expect(palmSpec(pose, 'l', 1, boneIndex, { bare: true, onHood: false }).region(0.05, 0)).toBe(REGION.skin);
  });

  it('gant coupé à mi-doigt : paume gantée, bouts des doigts nus', () => {
    const { b, tips } = build();
    const regions = new Set(b.regions);
    expect(regions).toContain(REGION.glove);
    expect(regions).toContain(REGION.skin);
    const ps = points(b);
    for (const t of tips) {
      const near = ps.map((p, i) => [p.distanceTo(t), b.regions[i]!] as const).sort((a, c) => a[0] - c[0])[0]!;
      expect(near[1]).toBe(REGION.skin);
    }
  });

  it('le coureur à pied n’a pas de gant', () => {
    expect(new Set(build(true, false).b.regions)).not.toContain(REGION.glove);
  });

  it('reste légère : au plus 2500 triangles par main', () => {
    expect(build().b.indices.length / 3).toBeLessThanOrEqual(2500);
  });
});
