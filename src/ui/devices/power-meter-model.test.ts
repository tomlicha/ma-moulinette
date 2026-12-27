import { describe, expect, it } from 'vitest';
import { powerNote, powerRow, powerSummary, ZERO_HOW } from './power-meter-model';

describe('capteur de puissance : ce que l’écran en dit', () => {
  it('donne la puissance, sinon l’état', () => {
    expect(powerSummary({ state: 'connected', waiting: false, watts: 181.4 })).toBe('181 W');
    expect(powerSummary({ state: 'connected', waiting: false })).toBe('Connecté');
    expect(powerSummary({ state: 'connecting', waiting: true })).toBe('En attente');
    expect(powerSummary({ state: 'disconnected', waiting: false })).toBe('Non connecté');
  });

  it('sur l’affiche du trainer : une invite tant qu’il n’y a pas de capteur, et rien sans trainer', () => {
    const none = { trainer: false, added: false, summary: 'Non connecté' };
    expect(powerRow(none)).toBeUndefined();
    expect(powerRow({ ...none, trainer: true })).toEqual({ title: 'Ajouter un capteur de puissance', detail: 'Pour l’équilibre gauche / droite' });
    expect(powerRow({ trainer: false, added: true, summary: 'En attente' })).toEqual({ title: 'Capteur de puissance', detail: 'En attente' });
  });

  const base = { state: 'connected' as const, needsSide: false, noBalance: false, canZero: true, zeroing: { step: 'none' as const } };

  it('explique comment étalonner', () => {
    expect(powerNote(base)).toBe(ZERO_HOW);
    expect(powerNote({ ...base, canZero: false })).toBe('');
  });

  it('dit où en est l’étalonnage', () => {
    expect(powerNote({ ...base, zeroing: { step: 'done', offset: 12 } })).toBe('Capteur étalonné (décalage 12).');
    expect(powerNote({ ...base, zeroing: { step: 'failed', message: 'le capteur n’a pas répondu' } })).toBe('Étalonnage refusé : le capteur n’a pas répondu.');
  });

  it('pose la question avant de parler du zéro', () => {
    expect(powerNote({ ...base, needsSide: true })).toBe('Ton capteur n’envoie pas l’équilibre : dis ce qu’il mesure.');
  });

  it('dit qu’il n’y a rien à calculer quand les deux jambes arrivent sans leur part', () => {
    expect(powerNote({ ...base, noBalance: true })).toBe('Ce capteur ne dit pas la part de chaque jambe : pas d’équilibre à afficher.');
  });
});
