import { describe, expect, it } from 'vitest';
import { problems } from './check.ts';

describe('problems', () => {
  const code = ['Brancher', 'Vitesse {n}'];
  const page = ['Fermer'];

  it('rien à dire d’un dictionnaire complet', () => {
    expect(problems({ Brancher: 'Connect', 'Vitesse {n}': 'Gear {n}', Fermer: 'Close' }, code, page)).toEqual([]);
  });

  it('un texte sans traduction, des {valeurs} différentes, une entrée que rien n’utilise', () => {
    expect(problems({ 'Vitesse {n}': 'Gear {m}', Vieux: 'Old', Fermer: 'Close' }, code, page)).toEqual([
      'sans traduction : Brancher',
      'valeurs différentes : Vitesse {n} → Gear {m}',
      'entrée inutilisée : Vieux',
    ]);
  });
});
