import { describe, expect, it } from 'vitest';
import { cadenceSummary } from './cadence-model';

describe('cadenceSummary', () => {
  it.each([
    ['connected', false, 92.4, '92 tr/min'],
    ['connected', false, 0, '0 tr/min'],
    ['connected', false, undefined, 'Connecté'],
    ['connecting', false, undefined, 'Connexion…'],
    ['connecting', true, undefined, 'En attente'],
    ['error', true, undefined, 'En attente'],
    ['disconnected', false, 92, 'Non connecté'],
    ['error', false, undefined, 'Erreur de connexion'],
  ] as const)('%s, en attente %s, %s tr/min : « %s »', (state, waiting, rpm, expected) => {
    expect(cadenceSummary({ state, waiting, rpm })).toBe(expected);
  });
});
