import { describe, expect, it } from 'vitest';
import { dayOptions, friendRows, inviteNote, previewTexts } from './plan-model';

const NOW = new Date(2027, 0, 9, 12).getTime();

describe('les mots de « Proposer »', () => {
  it('les jours : tout de suite, puis aujourd’hui, demain, et la date courte', () => {
    expect(dayOptions(['2027-01-09', '2027-01-10', '2027-01-16'], NOW)).toEqual([
      { value: 'in:5', label: 'Dans 5 min' },
      { value: 'in:10', label: 'Dans 10 min' },
      { value: '2027-01-09', label: 'Aujourd’hui' },
      { value: '2027-01-10', label: 'Demain' },
      { value: '2027-01-16', label: 'Sam. 16' },
    ]);
  });

  it('l’aperçu de l’affiche suit les choix', () => {
    expect(previewTexts({ date: '2027-01-10', time: '18:30' }, 'Sweet spot', NOW)).toEqual({ title: 'Sweet spot', when: 'Demain · 18:30', badge: 'Ta sortie', cancelled: false });
    expect(previewTexts({ date: '2027-01-10', time: '' }, 'Sweet spot', NOW).when).toBe('Demain');
    expect(previewTexts({ date: 'in:5', time: '18:30' }, 'Sweet spot', NOW).when).toBe('Dans 5 min');
  });
});

describe('la rangée des amis', () => {
  it('dit où en est chacun, et le nomme en entier', () => {
    const state = [['Zoé', 'ask'], ['Marc', 'asked'], ['Léa', 'going'], ['Nico', 'full'], ['Sam', 'sending']] as const;
    const out = friendRows(state.map(([name, s]) => ({ id: name, name, state: s })));
    expect(out.map((r) => [r.label, r.disabled])).toEqual([['Inviter', false], ['Invitation envoyée', true], ['Y sera déjà', true], ['Complet', true], ['Envoi…', true]]);
    expect(out[0]).toMatchObject({ id: 'Zoé', name: 'Zoé', aria: 'Inviter Zoé' });
    expect(out[2]!.aria).toBe('Léa : Y sera déjà');
  });
});

describe('ce que la rangée des amis dit à la place', () => {
  it('cherche, personne, serveur muet ; rien quand les amis sont là', () => {
    expect(inviteNote('loading', 0)).toBe('On cherche tes amis…');
    expect(inviteNote('unavailable', 0)).toBe('Liste d’amis injoignable : réessaie dans un instant.');
    expect(inviteNote('ok', 0)).toBe('Aucun ami pour l’instant : ajoute-les depuis « Rouler avec d’autres ».');
    expect(inviteNote('ok', 2)).toBeUndefined();
  });

  it('un refus passe avant', () => {
    expect(inviteNote('ok', 2, 'invites_full')).toContain('invit');
  });
});
