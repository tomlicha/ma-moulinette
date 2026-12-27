import { Matrix4, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { MeshBuilder } from './mesh.ts';
import { addRoadShoe, CLEAT_DEPTH, ROAD_SHOE_LENGTH, ROAD_SOLE } from './road-shoe.ts';

/** La cheville dans le repère de la chaussure posée sur la pédale. */
const ANKLE_X = -0.08;

const one = (outer: 1 | -1 = 1) => {
  const b = new MeshBuilder();
  addRoadShoe(b, new Matrix4(), { joints: [0], weights: [1] }, outer);
  return b;
};
const points = (b: MeshBuilder) => Array.from({ length: b.positions.length / 3 }, (_, i) => new Vector3().fromArray(b.positions, i * 3));
const ofRegion = (b: MeshBuilder, region: number) => points(b).filter((_, i) => b.regions[i] === region);

/** La zone du premier triangle rencontré en descendant sur `(x, z)`. */
function seenFromAbove(b: MeshBuilder, x: number, z: number): number | undefined {
  const ps = points(b);
  const ray = new Ray(new Vector3(x, 1, z), new Vector3(0, -1, 0));
  let best: number | undefined;
  let height = -Infinity;
  const hit = new Vector3();
  for (let i = 0; i < b.indices.length; i += 3) {
    const [a, c, d] = [0, 1, 2].map((k) => b.indices[i + k]!) as [number, number, number];
    if (ray.intersectTriangle(ps[a]!, ps[c]!, ps[d]!, false, hit) && hit.y > height) {
      height = hit.y;
      best = b.regions[a];
    }
  }
  return best;
}

describe('chaussure de route', () => {
  const b = one();

  it('n’emprunte aucune zone des lunettes ni du casque : elle resterait cachée, ou entrerait dans leur photo', () => {
    const theirs = new Set<number>([REGION.lens, REGION.eyewear, REGION.lensHalf, REGION.eyewearHalf, REGION.lensRound, REGION.eyewearRound, REGION.helmet, REGION.helmetAlt, REGION.liner, REGION.helmetLiner]);
    expect(b.regions.filter((r) => theirs.has(r))).toEqual([]);
  });

  it('a la longueur d’une pointure 43, pointe vers +x', () => {
    const xs = points(b).map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(ROAD_SHOE_LENGTH, 2);
    expect(ROAD_SHOE_LENGTH).toBeCloseTo(0.28, 2);
  });

  it('semelle posée à y = 0 : seule la cale passe dessous, sous l’avant-pied', () => {
    const below = points(b).filter((p) => p.y < -0.001);
    expect(below.length).toBeGreaterThan(0);
    for (const p of below) {
      expect(p.x).toBeGreaterThan(0); // tiers avant : l'avant-pied est à 0,68 L du talon
      expect(p.y).toBeGreaterThanOrEqual(-CLEAT_DEPTH - 1e-6);
    }
  });

  it('semelle à chant visible mais fine', () => {
    expect(ROAD_SOLE).toBeGreaterThanOrEqual(0.008);
    expect(ROAD_SOLE).toBeLessThanOrEqual(0.011);
    const midfoot = ofRegion(b, REGION.sole).filter((p) => Math.abs(p.x) < 0.02 && Math.abs(p.z) > 0.03);
    expect(Math.max(...midfoot.map((p) => p.y))).toBeGreaterThanOrEqual(ROAD_SOLE);
  });

  it('tige basse : rien ne dépasse 12 cm', () => {
    expect(Math.max(...points(b).map((p) => p.y))).toBeLessThan(0.12);
  });

  it('ouverte à la cheville : d’en haut on voit le fond sombre', () => {
    expect(seenFromAbove(b, ANKLE_X, 0.004)).toBe(REGION.sole);
    expect(seenFromAbove(b, ANKLE_X + 0.02, -0.01)).toBe(REGION.sole);
  });

  it('laisse passer la jambe : la tige ne la traverse pas', () => {
    const outer = new Set<number>([REGION.shoe, REGION.jersey, REGION.carbon]);
    const inside = points(b).filter((p, i) => outer.has(b.regions[i]!) && p.y > 0.05 && Math.hypot(p.x - ANKLE_X, p.z) < 0.026);
    expect(inside).toEqual([]);
  });

  it('semelle, tige, accents à la couleur du maillot, contrefort : chaque zone est là', () => {
    const regions = new Set(b.regions);
    for (const name of ['sole', 'shoe', 'jersey', 'carbon', 'alloy'] as const) expect(regions).toContain(REGION[name]);
  });

  it('deux molettes, du côté extérieur demandé', () => {
    for (const outer of [1, -1] as const) {
      const screws = ofRegion(one(outer), REGION.alloy);
      for (const p of screws) expect(Math.sign(p.z)).toBe(outer);
      const xs = screws.map((p) => p.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.025); // deux molettes écartées
    }
  });

  it('les faces regardent dehors : le volume signé est positif', () => {
    const ps = points(b);
    let six = 0;
    for (let i = 0; i < b.indices.length; i += 3) six += ps[b.indices[i]!]!.dot(ps[b.indices[i + 1]!]!.clone().cross(ps[b.indices[i + 2]!]!));
    expect(six / 6).toBeGreaterThan(0.0002);
  });

  it('reste légère : au plus 8000 triangles, relief compris', () => {
    expect(b.indices.length / 3).toBeLessThanOrEqual(8000);
  });
});
