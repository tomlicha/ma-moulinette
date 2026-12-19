import { Vector3 } from 'three';

import { describe, expect, it } from 'vitest';
import { GLASSES_REGIONS, REGION } from '../../src/render/core/asset-contract.ts';
import { BIND_CRANK, solvePose, solveTorsoAngle } from '../../src/render/riders/rider-pose.ts';
import { BIKE_FIT } from './bike.ts';
import { buildGlasses, GLASSES_SPECS } from './glasses.ts';
import { EAR_C, GLASSES_BUILT, HEAD_SCALE, headFrame, headSdf, toLocal } from './head.ts';
import { MeshBuilder } from './mesh.ts';

const pose = solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT));
const F = headFrame(pose);

/** Les sommets d'une paire, dans le repère de la tête (mètres d'une tête réelle), par zone. */
function build(model: 'shield' | 'half' | 'round') {
  const b = new MeshBuilder();
  const res = buildGlasses(b, F, headSdf, 0, model);
  const local = Array.from({ length: b.positions.length / 3 }, (_, i) => toLocal(F, b.positions[i * 3]!, b.positions[i * 3 + 1]!, b.positions[i * 3 + 2]!));
  const { lens, frame } = GLASSES_REGIONS[model];
  return {
    b,
    res,
    lens: local.filter((_, i) => b.regions[i] === REGION[lens]),
    frame: local.filter((_, i) => b.regions[i] === REGION[frame]),
    regions: new Set(b.regions),
  };
}

const span = (ps: number[][], axis: number) => Math.max(...ps.map((p) => p[axis]!)) - Math.min(...ps.map((p) => p[axis]!));

describe.each(['shield', 'half', 'round'] as const)('lunettes %s', (model) => {
  const g = build(model);

  it('laissent un jour avec la peau : 3 mm, 1 mm près du nez', () => {
    for (const [x, y, z] of g.lens) expect(headSdf(x!, y!, z!), `${x} ${y} ${z}`).toBeGreaterThanOrEqual(Math.abs(x!) < 0.012 ? 0.001 : 0.003);
  });

  it('ne traversent la peau nulle part', () => {
    for (const [x, y, z] of g.frame) expect(headSdf(x!, y!, z!), `${x} ${y} ${z}`).toBeGreaterThanOrEqual(0.0005);
  });

  it('ont une monture posée sur le haut du verre : son axe passe à moins de 1,5 mm du bord', () => {
    for (const p of g.res.lensTop) {
      const d = Math.min(...g.res.rimLine.map((r) => r.distanceTo(p))) / HEAD_SCALE;
      expect(d, `${p.toArray()}`).toBeLessThanOrEqual(0.0015);
    }
  });

  it('posent leurs branches sur le haut des oreilles', () => {
    expect(g.res.earRests).toHaveLength(2);
    for (const p of g.res.earRests) {
      const [x, y, z] = toLocal(F, p.x, p.y, p.z);
      const ear = new Vector3(Math.sign(x) * EAR_C[0], EAR_C[1] + 0.027, EAR_C[2]);
      expect(new Vector3(x, y, z).distanceTo(ear)).toBeLessThanOrEqual(0.012);
    }
  });

  it('n’ont que leurs deux zones', () => {
    const { lens, frame } = GLASSES_REGIONS[model];
    expect([...g.regions].sort()).toEqual([REGION[lens], REGION[frame]].sort());
  });

  it('ont l’échancrure du nez en bas', () => {
    // Au milieu, le verre (ou le pont) est plus haut qu'à hauteur des yeux : l'échancrure est sous le nez, pas au-dessus.
    const middle = g.lens.filter((p) => Math.abs(p[0]!) < 0.004);
    const atEye = g.lens.filter((p) => Math.abs(Math.abs(p[0]!) - 0.0315) < 0.004);
    expect(Math.min(...atEye.map((p) => p[1]!))).toBeLessThan(middle.length ? Math.min(...middle.map((p) => p[1]!)) : Infinity);
    expect(Math.max(...atEye.map((p) => p[1]!))).toBeGreaterThan(0.024); // le haut du verre couvre le sourcil
  });
});

describe('cotes', () => {
  it('grand écran : 12,5 à 14 cm de large, 5 cm de haut devant l’œil', () => {
    const { lens } = build('shield');
    expect(span(lens, 0)).toBeGreaterThanOrEqual(0.125);
    expect(span(lens, 0)).toBeLessThanOrEqual(0.14);
    const eye = lens.filter((p) => Math.abs(p[0]! - 0.0315) < 0.003);
    expect(span(eye, 1)).toBeGreaterThanOrEqual(0.048);
    expect(span(eye, 1)).toBeLessThanOrEqual(0.056);
  });

  it('demi-cerclées : deux verres de 5,5 à 6,2 cm', () => {
    const { lens } = build('half');
    const left = lens.filter((p) => p[0]! > 0);
    expect(left.length).toBeGreaterThan(0);
    expect(span(left, 0)).toBeGreaterThanOrEqual(0.055);
    expect(span(left, 0)).toBeLessThanOrEqual(0.062);
  });

  it('rondes : deux verres de 4,2 à 4,8 cm de diamètre', () => {
    const { lens } = build('round');
    const left = lens.filter((p) => p[0]! > 0);
    expect(span(left, 1)).toBeGreaterThanOrEqual(0.042);
    expect(span(left, 1)).toBeLessThanOrEqual(0.048);
  });

  it('les trois paires ensemble : 6 000 triangles au plus', () => {
    const tris = (['shield', 'half', 'round'] as const).map((m) => build(m).res.tris);
    expect(tris.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(6000);
  }, 120_000); // construit la tête en cage, lente quand toute la suite tourne
});

describe('dans le modèle', () => {
  it('les trois paires sont fabriquées : la matière n’affiche que celle qu’on porte', () => {
    expect([...GLASSES_BUILT].sort()).toEqual(['half', 'round', 'shield']);
  });
});

describe('contours', () => {
  it.each(['shield', 'half', 'round'] as const)('%s : le bas du verre ne passe jamais au-dessus du haut', (model) => {
    for (const l of GLASSES_SPECS[model].lenses)
      for (let i = 0; i <= 200; i++) {
        const u = -1 + i / 100;
        expect(l.top(u) - l.bottom(u), `u = ${u}`).toBeGreaterThanOrEqual(-1e-9);
      }
  });
});
