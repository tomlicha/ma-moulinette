import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { BIKE_FIT, pedal } from './bike.ts';
import { MeshBuilder } from './mesh.ts';
import { discWheel, frontBottle, frontHub, frontSpokes, rearHub, rearSpokes, saddleBottle, TRI_FIT, triCrankset, triFrame, triSpokeWheel } from './tri-bike.ts';

const built = await triFrame();

const FRONT_AXLE = new Vector3(0, 0.34, 0.585);
const REAR_AXLE = new Vector3(0, 0.34, -0.405);

const vertex = (m: MeshBuilder, i: number) => new Vector3(m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]);
const vertices = (m: MeshBuilder) => Array.from({ length: m.positions.length / 3 }, (_, i) => vertex(m, i));

describe('vélo de triathlon', () => {
  it('même boîtier, mêmes manivelles et pédales que le vélo de route : la jambe ne change pas', () => {
    expect(TRI_FIT.bb).toEqual(BIKE_FIT.bb);
    expect(TRI_FIT.crankLength).toBe(BIKE_FIT.crankLength);
    expect(TRI_FIT.pedalHalfWidth).toBe(BIKE_FIT.pedalHalfWidth);
  });

  it('le cadre et la fourche laissent au moins 5 mm autour de chaque pneu', () => {
    const gap = (axle: Vector3, p: Vector3) => Math.hypot(Math.hypot(p.y - axle.y, p.z - axle.z) - (0.34 - 0.014), p.x) - 0.014;
    for (const axle of [REAR_AXLE, FRONT_AXLE]) {
      let closest = Infinity;
      for (let t = 0; t < built.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => vertex(built, built.indices[t + k]!)) as [Vector3, Vector3, Vector3];
        const middle = a.clone().add(b).add(c).divideScalar(3);
        closest = Math.min(closest, gap(axle, a), gap(axle, b), gap(axle, c), gap(axle, middle));
      }
      expect(closest).toBeGreaterThan(0.005);
    }
  });

  it('tube diagonal : un dessous droit devant la roue avant, qui ne le découpe pas en arc, et un profil ni frêle ni massif', () => {
    // La ligne du dessous : `u` le long d'elle depuis le boîtier, `v` vers le haut du tube.
    const from = new Vector3(0, 0.262, 0.062);
    const along = new Vector3(0, 0.782, 0.624).normalize();
    const up = new Vector3(0, along.z, -along.y);
    const tube = vertices(built)
      .filter((p, i) => Math.abs(p.x) < 0.03 && (built.regions[i] === REGION.frame || built.regions[i] === REGION.decal))
      .map((p) => ({ u: p.clone().sub(from).dot(along), v: p.clone().sub(from).dot(up) }))
      .filter((p) => p.v > -0.04 && p.v < 0.11);
    const slices = [0.14, 0.2, 0.26, 0.32, 0.38].map((u) => tube.filter((p) => Math.abs(p.u - u) < 0.03).map((p) => p.v));
    const under = slices.map((s) => Math.min(...s));
    const depth = slices.map((s, i) => Math.max(...s) - under[i]!);
    expect(Math.max(...under) - Math.min(...under)).toBeLessThan(0.008);
    for (const d of depth) {
      expect(d).toBeGreaterThan(0.065);
      expect(d).toBeLessThan(0.09);
    }
  });

  it('le réservoir avant se loge entre les prolongateurs, au-dessus de la potence', () => {
    const front = vertices(frontBottle());
    // La coque seule (le ventre et le dessus) : les entretoises et leurs colliers, eux, enserrent les tubes.
    const shell = front.filter((v) => Math.abs(v.x) < 0.045 && v.y > 0.876 && v.z < 0.675);
    const extensionX = (z: number) => (z < 0.52 ? 0.094 - ((z - 0.365) / 0.155) * 0.006 : 0.088 - ((z - 0.52) / 0.125) * 0.036);
    for (const v of shell) expect(Math.abs(v.x), `à z = ${v.z}`).toBeLessThan(extensionX(v.z) - 0.0112);
    const stem = front.filter((v) => v.z < 0.51 && Math.abs(v.x) < 0.02);
    expect(Math.min(...stem.map((v) => v.y))).toBeGreaterThan(0.874);
  });

  it('les appuis du cycliste tombent sur le vélo : selle, cocottes, coussinets et poignées', () => {
    const all = vertices(built);
    const aero = TRI_FIT.aero!;
    for (const [name, p] of Object.entries({ saddle: TRI_FIT.saddle, hoodL: TRI_FIT.hoodL, hoodR: TRI_FIT.hoodR, ...aero })) {
      const at = new Vector3(p.x, p.y, p.z);
      expect(Math.min(...all.map((v) => v.distanceTo(at))), name).toBeLessThan(0.035);
    }
  });

  it('reste léger : monté d’origine comme le vélo de route, et à peine plus avec toutes ses options', () => {
    const count = (...meshes: MeshBuilder[]) => meshes.reduce((n, m) => n + m.triangleCount, 0);
    const always = count(built, frontHub(), rearHub(), triCrankset(), pedal(1), pedal(-1));
    expect(always + count(frontSpokes(), rearSpokes())).toBeLessThan(45_000);
    expect(always + count(triSpokeWheel(), discWheel(), frontBottle(), saddleBottle())).toBeLessThan(47_000);
  });
});
