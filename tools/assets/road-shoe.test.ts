import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { MeshBuilder } from './mesh.ts';
import { addRoadShoe, CLEAT_DEPTH, ROAD_SHOE_LENGTH, ROAD_SOLE } from './road-shoe.ts';

const one = (outer: 1 | -1 = 1) => {
  const b = new MeshBuilder();
  addRoadShoe(b, new Matrix4(), { joints: [0], weights: [1] }, outer);
  return b;
};
const points = (b: MeshBuilder) => Array.from({ length: b.positions.length / 3 }, (_, i) => new Vector3().fromArray(b.positions, i * 3));
const ofRegion = (b: MeshBuilder, region: number) => points(b).filter((_, i) => b.regions[i] === region);

describe('chaussure de route', () => {
  it('n’emprunte aucune zone des lunettes : elle resterait cachée avec une autre paire', () => {
    const glasses = new Set<number>([REGION.lens, REGION.eyewear, REGION.lensHalf, REGION.eyewearHalf, REGION.lensRound, REGION.eyewearRound]);
    expect(one().regions.filter((r) => glasses.has(r))).toEqual([]);
  });

  it('a la longueur d’une pointure 43, pointe vers +x', () => {
    const xs = points(one()).map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(ROAD_SHOE_LENGTH, 2);
    expect(ROAD_SHOE_LENGTH).toBeCloseTo(0.28, 2);
  });

  it('semelle fine posée à y = 0 : seule la cale passe dessous, sous l’avant-pied', () => {
    expect(ROAD_SOLE).toBeLessThanOrEqual(0.008);
    const below = points(one()).filter((p) => p.y < -0.001);
    expect(below.length).toBeGreaterThan(0);
    for (const p of below) {
      expect(p.x).toBeGreaterThan(0); // tiers avant : l'avant-pied est à 0,68 L du talon
      expect(p.y).toBeGreaterThanOrEqual(-CLEAT_DEPTH - 1e-6);
    }
  });

  it('tige basse : le haut du col reste sous 12 cm', () => {
    expect(Math.max(...points(one()).map((p) => p.y))).toBeLessThan(0.12);
  });

  it("semelle, tige, passants de la couleur du maillot, molette : chaque zone est là", () => {
    const regions = new Set(one().regions);
    for (const name of ['sole', 'shoe', 'jersey', 'carbon'] as const) expect(regions).toContain(REGION[name]);
  });

  it('la molette est du côté extérieur demandé', () => {
    for (const outer of [1, -1] as const) {
      const dial = ofRegion(one(outer), REGION.carbon);
      const z = dial.reduce((s, p) => s + p.z, 0) / dial.length;
      expect(Math.sign(z)).toBe(outer);
    }
  });

  it('les faces regardent dehors : le volume signé est positif', () => {
    const b = one();
    const ps = points(b);
    let six = 0;
    for (let i = 0; i < b.indices.length; i += 3) six += ps[b.indices[i]!]!.dot(ps[b.indices[i + 1]!]!.clone().cross(ps[b.indices[i + 2]!]!));
    expect(six / 6).toBeGreaterThan(0.0003);
  });

  it('reste légère : au plus 3200 triangles', () => {
    expect(one().indices.length / 3).toBeLessThanOrEqual(3200);
  });
});
