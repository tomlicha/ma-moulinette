import { describe, expect, it } from 'vitest';
import { CHALLENGES, type ChallengeState } from '../../domain/progress/challenges/challenges';
import { showcasePanel } from './garage-showcase-model';

const state = (id: string, over: Partial<ChallengeState> = {}): ChallengeState => ({ challenge: CHALLENGES.find((c) => c.id === id)!, value: 0, done: false, hinted: false, ...over });
const states = [
  state('everest', { done: true, unlockedBy: { rideId: 'r', day: '2027-01-09' } }),
  state('aube'),
  state('mont-blanc', { value: 2500, hinted: true }),
];

describe('le panneau de la vitrine', () => {
  it('« Défis », et le compte des réussis', () => {
    const p = showcasePanel({ states, selected: 0 });
    expect(p.kicker).toBe('Défis');
    expect(p.title).toBe('1 sur 3');
  });

  it('une place réussie : son nom, sa date, la pièce gagnée et ses points', () => {
    const { card } = showcasePanel({ states, selected: 0 });
    expect(card).toMatchObject({ kind: 'done', title: 'Everest' });
    expect(card.line).toContain('9 janv. 2027');
    expect(card.detail).toContain('Casque blanc et or · 500 points');
  });

  it('une place cachée : son énigme, sa récompense cachée ; à mi-chemin, sa barre', () => {
    expect(showcasePanel({ states, selected: 1 }).card).toMatchObject({ kind: 'hidden', title: '?', line: 'La route appartient à qui se lève.' });
    expect(showcasePanel({ states, selected: 1 }).card.detail).toContain('Récompense cachée');
    expect(showcasePanel({ states, selected: 2 }).card.progress?.share).toBeGreaterThan(0);
  });

  it('les places : leur objet, un libellé qui ne dévoile rien d’un défi caché, seule la choisie pressée', () => {
    const { places } = showcasePanel({ states, selected: 2 });
    expect(places.map((p) => p.kind)).toEqual(['gold', 'hidden', 'hidden']);
    expect(places[0]!.label).toBe('Everest, réussi');
    expect(places[1]!.label).toBe('Défi caché : La route appartient à qui se lève.');
    expect(places.map((p) => p.pressed)).toEqual([false, false, true]);
    expect(places.map((p) => p.id)).toEqual(['everest', 'aube', 'mont-blanc']);
  });
});
