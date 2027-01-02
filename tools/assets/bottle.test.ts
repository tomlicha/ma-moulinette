import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BIDON_RADIUS } from '../../src/render/core/bidon-profile.ts';
import { aeroReservoir, airfoilThickness, bidon, sportCage } from './bottle.ts';
import { MeshBuilder } from './mesh.ts';

const vertices = (b: MeshBuilder) => Array.from({ length: b.positions.length / 3 }, (_, i) => new Vector3(b.positions[i * 3], b.positions[i * 3 + 1], b.positions[i * 3 + 2]));

/** Bidon debout à l'origine, son support derrière (−z) : `s` est la hauteur, `r` l'écart à l'axe. */
function held(piece: typeof bidon) {
  const b = new MeshBuilder();
  piece(b, new Vector3(), new Vector3(0, 1, 0), new Vector3(0, 0, 1));
  return vertices(b).map((v) => ({ s: v.y, r: Math.hypot(v.x, v.z), z: v.z }));
}

describe('porte-bidon', () => {
  const cage = held(sportCage);
  const bottle = held(bidon);

  it('tient le bidon : le bout des bras se loge dans sa gorge, le crochet passe sous le fond', () => {
    const tips = cage.filter((v) => v.s > 0.128 && v.z > -0.02);
    expect(tips.length).toBeGreaterThan(0);
    expect(Math.max(...tips.map((v) => v.r)), 'rentrés sous la hanche du bidon').toBeLessThan(BIDON_RADIUS + 0.003);
    expect(Math.min(...cage.map((v) => v.s))).toBeLessThan(0);
    expect(Math.min(...bottle.map((v) => v.s))).toBeGreaterThanOrEqual(-1e-6);
  });

  it('laisse la face libre ouverte au milieu : on sort le bidon de la main', () => {
    const front = cage.filter((v) => v.s > 0.05 && v.s < 0.1 && v.z > BIDON_RADIUS * 0.95);
    expect(front).toEqual([]);
  });
});

describe('réservoir aéro entre les prolongateurs', () => {
  const nose = new Vector3(0, 0, 0.27);
  const tail = new Vector3();
  const b = new MeshBuilder();
  aeroReservoir(b, nose, tail);
  const all = vertices(b);
  /** Demi-largeur de la coque à la part `u` de sa longueur, depuis le nez. */
  const half = (u: number) => Math.max(...all.filter((v) => Math.abs((nose.z - v.z) / nose.z - u) < 0.05).map((v) => Math.abs(v.x)));

  it('a un profil d’aile : nez rond devant, maître-couple au tiers, queue fine', () => {
    expect(airfoilThickness(0.3)).toBeCloseTo(1, 1);
    expect(half(0.3)).toBeGreaterThan(half(0.06));
    expect(half(0.3)).toBeGreaterThan(half(0.85) * 2);
    expect(half(0.06), 'le nez est déjà bien plein').toBeGreaterThan(half(0.85));
  });

  it('plus haut que large, pour fendre l’air entre les bras', () => {
    const size = (k: 'x' | 'y') => Math.max(...all.map((v) => v[k])) - Math.min(...all.map((v) => v[k]));
    expect(size('y')).toBeGreaterThan(size('x'));
  });
});
