import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REGION, REGION_NAMES } from '../../src/render/core/asset-contract.ts';
import { framingOf } from '../../src/render/riders/piece-framing.ts';
import { OUTSOLE, SHOE_LENGTH, shoeBottom, shoeFoam } from '../../src/shared/running-shoe.ts';
import { MeshBuilder } from './mesh.ts';
import { addRunningShoe, shoePair } from './running-shoe.ts';

const points = (b: MeshBuilder) => Array.from({ length: b.positions.length / 3 }, (_, i) => new Vector3().fromArray(b.positions, i * 3));
const one = () => {
  const b = new MeshBuilder();
  addRunningShoe(b, new Matrix4(), { joints: [0], weights: [1] });
  return b;
};

describe('chaussure de running', () => {
  it('aucune de ses zones n’entre dans la photo de la casquette', () => {
    const cap = framingOf('helmet', 'run').regions;
    expect([...new Set(one().regions)].map((r) => REGION_NAMES[r]!).filter((r) => cap.includes(r))).toEqual([]);
  });

  it('semelle au sol, talon plus épais que l’avant, pointe relevée', () => {
    const ps = points(one());
    expect(Math.min(...ps.map((p) => p.y))).toBeCloseTo(0, 3);
    expect(shoeFoam(0.15) - shoeBottom(0.15)).toBeGreaterThan(1.4 * (shoeFoam(0.66) - shoeBottom(0.66)));
    expect(shoeBottom(1)).toBeGreaterThan(OUTSOLE);
    expect(Math.max(...ps.map((p) => p.x)) - Math.min(...ps.map((p) => p.x))).toBeCloseTo(SHOE_LENGTH + 0.016, 1);
  });

  it('chaque zone de couleur est là', () => {
    const regions = new Set(one().regions);
    for (const name of ['sole', 'runFoam', 'runUpper', 'jerseyAlt', 'liner'] as const) expect(regions).toContain(REGION[name]);
  });

  it('les faces regardent dehors : le volume signé est positif', () => {
    const b = one();
    const ps = points(b);
    let six = 0;
    for (let i = 0; i < b.indices.length; i += 3) {
      six += ps[b.indices[i]!]!.dot(ps[b.indices[i + 1]!]!.clone().cross(ps[b.indices[i + 2]!]!));
    }
    expect(six / 6).toBeGreaterThan(0.0003);
  });

  it('la paire tient sur le paillasson et reste légère', () => {
    const b = shoePair();
    expect(b.triangleCount).toBeLessThan(3000);
    for (const p of points(b)) {
      expect(Math.abs(p.x)).toBeLessThan(0.425);
      expect(Math.abs(p.z)).toBeLessThan(0.21);
    }
  });
});
