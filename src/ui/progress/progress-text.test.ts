import { describe, expect, it } from 'vitest';
import { rideFixture } from '../../domain/progress/ride-fixture';
import { scoreRides } from '../../domain/progress/score';
import { dropsEarned, duration, gainLines, highlightText, levelTitle, rideLine, toNext } from './progress-text';

const names = (id: string) => (id === 'col' ? 'Col des Érables' : undefined);

describe('mots de la progression', () => {
  it('rassemble les gains par raison, dans un ordre fixe', () => {
    expect(
      gainLines([
        { kind: 'record', points: 25, window: 's60' },
        { kind: 'effort', points: 20 },
        { kind: 'record', points: 25, window: 's5' },
        { kind: 'effort', points: 12 },
      ]),
    ).toEqual([
      { label: 'Effort', points: 32 },
      { label: 'Record personnel × 2', points: 50 },
    ]);
  });

  it('dit un record, un parcours bouclé et la semaine', () => {
    expect(highlightText({ kind: 'record', window: 's300', watts: 191, gainW: 4 }, names)).toEqual({ title: 'Meilleur 5 minutes : 191 W', detail: 'Ton record, 4 W de mieux' });
    expect(highlightText({ kind: 'loop', courseId: 'col' }, names).title).toBe('Col des Érables bouclé');
    expect(highlightText({ kind: 'week', rides: 3, movingS: 6720 }, names)).toEqual({ title: '3ᵉ sortie de la semaine', detail: '1 h 52 en selle depuis lundi' });
  });

  it('annonce le niveau et ce qui manque', () => {
    expect(levelTitle({ level: 4, into: 55, span: 190 }, true)).toBe('Nouveau niveau : 4 !');
    expect(toNext({ level: 4, into: 55, span: 190 })).toBe('135 points avant le niveau 5');
    expect(toNext({ level: 4, into: 189, span: 190 })).toBe('1 point avant le niveau 5');
    expect(duration(3600)).toBe('1 h 00');
  });

  it('nomme une sortie par sa séance, sinon par son parcours', () => {
    const [free, workout] = scoreRides([rideFixture(1, { distanceM: 21_300 }), rideFixture(2, { workouts: [{ name: 'Seuil', completed: true }] })], []);
    expect(rideLine(free!, names).title).toBe('Col des Érables');
    expect(rideLine(free!, names).detail).toMatch(/30 min · 21,3 km$/);
    expect(rideLine(workout!, names).title).toBe('Seuil');
  });
});

describe('les gouttes du récapitulatif', () => {
  it('« +42 gouttes », et rien pour zéro', () => {
    expect(dropsEarned(42)).toBe('+42 gouttes');
    expect(dropsEarned(1)).toBe('+1 goutte');
    expect(dropsEarned(0)).toBeUndefined();
  });
});
