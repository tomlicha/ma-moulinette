import { describe, expect, it } from 'vitest';
import { problems } from './check.ts';

describe('problems', () => {
  const code = ['Brancher', 'Vitesse {n}'];
  const page = ['Fermer'];

  it('rien à dire d’un dictionnaire complet', () => {
    expect(problems({ Brancher: 'Connect', 'Vitesse {n}': 'Gear {n}' }, code, page, false)).toEqual([]);
  });

  it('un texte du code sans traduction, des {valeurs} différentes, une entrée que rien n’utilise', () => {
    expect(problems({ 'Vitesse {n}': 'Gear {m}', Vieux: 'Old' }, code, page, false)).toEqual([
      'sans traduction : Brancher',
      'valeurs différentes : Vitesse {n} → Gear {m}',
      'entrée inutilisée : Vieux',
    ]);
  });

  it('une langue publiée doit aussi traduire les pages', () => {
    expect(problems({ Brancher: 'a', 'Vitesse {n}': '{n}' }, code, page, true)).toEqual(['sans traduction : Fermer']);
  });
});
