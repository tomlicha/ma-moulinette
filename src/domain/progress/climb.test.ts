import { describe, expect, it } from 'vitest';
import { challengeStates } from './challenges/challenges';
import { climbOf, stageOf, teasedChallenge } from './climb';

const at = (level: number, into = 0, span = 100) => climbOf({ level, into, span });

describe('la montée', () => {
  it('mène au prochain niveau à pièce rare après le suivant', () => {
    expect(at(1)).toMatchObject({ next: 2, summit: 5, between: [3, 4] });
    expect(at(12)).toMatchObject({ next: 13, summit: 15, between: [14] });
    expect(at(13)).toMatchObject({ next: 14, summit: 15, between: [] });
  });

  it('vise le sommet d’après quand le niveau suivant donne déjà une pièce rare', () => {
    expect(at(14)).toMatchObject({ next: 15, summit: 20, between: [16, 17, 18, 19] });
  });

  it('dit la part du niveau faite, sans jamais sortir de 0 à 1', () => {
    expect(at(2, 65, 130).share).toBe(0.5);
    expect(at(2, 500, 130).share).toBe(1);
  });

  it('change de décor aux niveaux 10 et 30', () => {
    expect([1, 9, 10, 29, 30, 80].map(stageOf)).toEqual(['plain', 'plain', 'cols', 'cols', 'clouds', 'clouds']);
  });
});

describe('le défi de la montgolfière', () => {
  const states = challengeStates([], { loops: [] });

  it('change d’un niveau à l’autre, parmi les défis encore cachés', () => {
    expect(teasedChallenge(states, 3)).toBe(states[3]);
    expect(teasedChallenge(states, 3 + states.length)).toBe(states[3]);
  });

  it('préfère un cumul à mi-chemin, et se tait quand tout est réussi', () => {
    const hinted = states.map((s, i) => (i === 5 ? { ...s, hinted: true } : s));
    expect(teasedChallenge(hinted, 3)).toBe(hinted[5]);
    expect(teasedChallenge(states.map((s) => ({ ...s, done: true })), 3)).toBeUndefined();
  });
});
