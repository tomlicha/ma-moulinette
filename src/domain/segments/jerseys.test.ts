import { describe, expect, it } from 'vitest';
import { jerseyFor, jerseyHolders, type JerseyBest } from './jerseys';

const best = (segmentId: string, userId: string, durationMs: number, atMs = 1): JerseyBest => ({ segmentId, userId, durationMs, atMs });

describe('les maillots du jour', () => {
  it('le meilleur d’une montée porte les pois, le meilleur d’un sprint le vert', () => {
    const held = jerseyHolders([best('mur', 'ana', 200_000), best('sprint-pres', 'ben', 20_000)]);
    expect([...held]).toEqual([['ana', 'polka'], ['ben', 'green']]);
  });

  it('à un record de chaque, le vert, quel que soit l’ordre', () => {
    const rows = [best('mur', 'ana', 200_000), best('sprint-pres', 'ana', 20_000)];
    expect(jerseyHolders(rows).get('ana')).toBe('green');
    expect(jerseyHolders([...rows].reverse()).get('ana')).toBe('green');
  });

  it('chaque détenteur d’au moins un record : plusieurs peuvent porter le même', () => {
    const held = jerseyHolders([best('mur', 'ana', 200_000), best('col', 'ben', 900_000)]);
    expect([held.get('ana'), held.get('ben')]).toEqual(['polka', 'polka']);
  });

  it('seul le meilleur temps du segment compte ; à égalité, le premier arrivé', () => {
    const held = jerseyHolders([best('mur', 'ben', 210_000, 1), best('mur', 'ana', 200_000, 9), best('col', 'cleo', 900_000, 5), best('col', 'dan', 900_000, 4)]);
    expect([...held.keys()].sort()).toEqual(['ana', 'dan']);
  });

  it('un segment inconnu ne donne rien', () => {
    expect(jerseyHolders([best('disparu', 'ana', 1000)]).size).toBe(0);
  });

  it('un tour complet ne donne pas de maillot', () => {
    expect(jerseyHolders([best('tour-gp-montreal', 'ana', 1_200_000)]).size).toBe(0);
    // Ni les virages de l'Alpe : vingt et un maillots à pois de plus ne diraient plus rien.
    expect(jerseyHolders([best('alpe-virage-21', 'ana', 60_000)]).size).toBe(0);
    // Ni les secteurs ni les descentes, chronométrés en fond.
    expect(jerseyHolders([best('secteur-117-labelle', 'ana', 2_000_000), best('descente-117', 'ana', 100_000)]).size).toBe(0);
  });

  it('la couleur du maillot suit le type du segment', () => {
    expect([jerseyFor('climb'), jerseyFor('sprint')]).toEqual(['polka', 'green']);
  });
});
