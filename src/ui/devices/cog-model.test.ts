import { describe, expect, it } from 'vitest';
import type { ShiftControllersState } from '../../app/shift-controllers';
import { clickSummary } from './cog-model';

const state = (over: Partial<ShiftControllersState> = {}): ShiftControllersState => ({
  connected: 0,
  connecting: false,
  waiting: false,
  missing: false,
  known: false,
  battery: undefined,
  canAdd: true,
  error: undefined,
  ...over,
});

describe('clickSummary', () => {
  it('propose de connecter, puis de reconnecter une manette connue', () => {
    expect(clickSummary(state(), true)).toMatchObject({ short: 'Ajoute ta manette Click', connectLabel: 'Connecter un Zwift Click' });
    expect(clickSummary(state({ known: true }), true)).toMatchObject({ short: 'Click à reconnecter', connectLabel: 'Reconnecter la manette' });
  });

  it('dit la pile et propose la seconde manette', () => {
    expect(clickSummary(state({ connected: 1, battery: 80 }), true)).toMatchObject({ tone: 'live', short: 'Click connecté · pile 80 %', connectLabel: 'Ajouter la 2ᵉ manette' });
    expect(clickSummary(state({ connected: 2 }), true).short).toBe('2 manettes connectées');
  });

  it('distingue la recherche, l’attente et l’échec', () => {
    expect(clickSummary(state({ connecting: true }), true).short).toBe('Recherche du Click…');
    expect(clickSummary(state({ waiting: true }), true).short).toBe('Click à réveiller');
    expect(clickSummary(state({ error: 'manette verrouillée' }), true).detail).toBe('Manette non connectée : manette verrouillée.');
  });

  it('sans Bluetooth, renvoie aux boutons de la vue', () => {
    expect(clickSummary(state(), false)).toMatchObject({ tone: 'idle', detail: 'Ce navigateur n’a pas le Bluetooth.' });
  });
});
