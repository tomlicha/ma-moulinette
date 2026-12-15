import { describe, expect, it } from 'vitest';
import type { ChallengeState } from '../progress/challenges/challenges';
import { OBJECTS, type Box } from './layout';
import { placeBoxes, placeFaces, showcaseLabel, showcaseOf, stepPlace, type Showcase } from './showcase';

let n = 0;
const state = (rarity: 'common' | 'rare' | 'legendary', done = true) => ({ challenge: { id: `d${n++}`, rarity }, done }) as ChallengeState;
const label = (done: number, total: number) => showcaseLabel({ places: [], done, total, glow: 0 } satisfies Showcase);

describe('la vitrine des défis', () => {
  it('une place par défi, dans l’ordre : légendaire réussi → or, rare → argent, ordinaire → médaille, sinon caché', () => {
    const states = [state('legendary'), state('rare'), state('common'), state('common', false)];
    const s = showcaseOf(states);
    expect(s.places.map((p) => p.kind)).toEqual(['gold', 'silver', 'medal', 'hidden']);
    expect(s.places.map((p) => p.id)).toEqual(states.map((x) => x.challenge.id));
    expect(s).toMatchObject({ done: 3, total: 4, glow: 0.75 });
  });

  it('rien de réussi, ou pas de défi du tout : elle ne brille pas', () => {
    expect(showcaseOf([state('rare', false)])).toMatchObject({ done: 0, total: 1, glow: 0 });
    expect(showcaseOf([])).toEqual({ places: [], done: 0, total: 0, glow: 0 });
  });

  it('dit le compte, et rien tant qu’on ne sait pas', () => {
    expect(label(6, 22)).toBe('La vitrine : 6 défis sur 22');
    expect(label(1, 22)).toBe('La vitrine : 1 défi sur 22');
    expect(label(0, 0)).toBe('La vitrine : tes défis');
  });

  const inside = (b: Box) => b.min.every((v, i) => v >= OBJECTS.showcase.min[i]! - 1e-9) && b.max.every((v, i) => v <= OBJECTS.showcase.max[i]! + 1e-9);
  const apart = (bs: Box[]) =>
    bs.every((a, i) => bs.every((b, j) => i === j || a.max[0]! <= b.min[0]! + 1e-9 || b.max[0]! <= a.min[0]! + 1e-9 || a.max[1]! <= b.min[1]! + 1e-9 || b.max[1]! <= a.min[1]! + 1e-9));

  it('22 places : deux rangées de 11, toutes dans la vitrine, sans chevauchement', () => {
    const bs = placeBoxes(22);
    expect(bs).toHaveLength(22);
    expect(bs.every(inside)).toBe(true);
    expect(apart(bs)).toBe(true);
    expect(new Set(bs.map((b) => b.min[1])).size).toBe(2);
    expect(bs[0]!.min[1]).toBeGreaterThan(bs[11]!.min[1]!); // la rangée 0 est en haut
    expect(bs[1]!.min[0]).toBeGreaterThan(bs[0]!.min[0]!); // de gauche à droite
  });

  it('23 places : une troisième rangée, toujours dans la vitrine', () => {
    const bs = placeBoxes(23);
    expect(bs.every(inside)).toBe(true);
    expect(apart(bs)).toBe(true);
    expect(new Set(bs.map((b) => b.min[1])).size).toBe(3);
  });

  it('flèches : une place à gauche ou à droite, une rangée en haut ou en bas, bloquées aux bords', () => {
    expect(stepPlace(0, 'ArrowLeft', 22)).toBe(0);
    expect(stepPlace(10, 'ArrowRight', 22)).toBe(11);
    expect(stepPlace(3, 'ArrowDown', 22)).toBe(14);
    expect(stepPlace(14, 'ArrowDown', 22)).toBe(14);
    expect(stepPlace(14, 'ArrowUp', 22)).toBe(3);
    expect(stepPlace(21, 'ArrowRight', 22)).toBe(21);
    expect(stepPlace(15, 'ArrowDown', 23)).toBe(15); // la rangée du dessous n'a qu'une place
  });
});

describe('placeFaces', () => {
  it('chaque place devient une face plate à la profondeur de son objet, de la même largeur', () => {
    const boxes = placeBoxes(22);
    placeFaces(22).forEach((f, i) => {
      const b = boxes[i]!;
      expect(f.min[2]).toBeCloseTo((b.min[2] + b.max[2]) / 2, 9);
      expect(f.max[2]).toBe(f.min[2]);
      expect([f.min[0], f.min[1], f.max[0], f.max[1]]).toEqual([b.min[0], b.min[1], b.max[0], b.max[1]]);
    });
  });
});
