import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { LOGO_LAYERS, logoPaint } from './badge.ts';
import { runningCap } from './cap.ts';
import { FIGURE } from './figure.ts';
import { headFrame, skinSdf, toLocal } from './head.ts';
import { dropHidden } from './hidden-faces.ts';
import { MeshBuilder } from './mesh.ts';

const F = headFrame(solveBindPose());
const local = (v: Vector3) => toLocal(F, v.x, v.y, v.z);

describe.each([['homme', FIGURE.m.face], ['femme', FIGURE.f.face]] as const)('la casquette (%s)', (_name, face) => {
  const b = new MeshBuilder();
  const badge: number[] = [];
  beforeAll(() => {
    runningCap(b, F, face);
    dropHidden(b, { from: 0, to: b.triangleCount, occluders: 'self' });
    for (const v of new Set(b.indices)) if (b.regions[v] === REGION.badge) badge.push(v);
  }, 240_000);

  it('reste légère', () => {
    expect(b.triangleCount).toBeGreaterThan(8_000);
    expect(b.triangleCount).toBeLessThanOrEqual(12_500);
  });

  it('a la toile, la seconde couleur, l’intérieur et l’écusson', () => {
    expect(new Set(b.indices.map((v) => b.regions[v]))).toEqual(new Set([REGION.helmet, REGION.helmetAlt, REGION.helmetLiner, REGION.badge]));
  });

  it('porte l’écusson devant, tourné dehors, dans ses quatre couleurs', () => {
    const coloured = (colour: number) => {
      const want = logoPaint(colour);
      return badge.filter((v) => want.every((c, k) => Math.abs(b.paint[v * 3 + k]! - c) < 1e-6));
    };
    for (const v of badge) expect(local(new Vector3().fromArray(b.positions, v * 3))[2]).toBeGreaterThan(0.06);
    for (const { colour } of LOGO_LAYERS) {
      expect(coloured(colour).length, colour.toString(16)).toBeGreaterThan(0);
      // Le tour cousu regarde de tous les côtés ; les couches, elles, regardent devant.
      for (const v of coloured(colour)) expect(new Vector3().fromArray(b.normals, v * 3).dot(F.face)).toBeGreaterThan(0);
    }
  });

  it('a partout une normale : sans elle, la face se dessine noire', () => {
    const without = [...new Set(b.indices)].filter((v) => Math.abs(new Vector3().fromArray(b.normals, v * 3).length() - 1) > 1e-3);
    expect(without).toEqual([]);
  });

  it('n’entre pas dans la tête', () => {
    const inside = [...new Set(b.indices)].map((v) => local(new Vector3().fromArray(b.positions, v * 3))).filter((p) => skinSdf(...p, face) < -0.001);
    expect(inside).toEqual([]);
  });
});
