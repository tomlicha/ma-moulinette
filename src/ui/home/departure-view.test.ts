import { describe, expect, it } from 'vitest';
import type { WaitLine } from '../../app/garage-departure';
import { barState, waitLineText } from './departure-view';

describe('waitLineText', () => {
  it('ne dit rien au démarrage, à la sortie et sans attente', () => {
    expect(waitLineText({ kind: 'starting' })).toBeUndefined();
    expect(waitLineText({ kind: 'going' })).toBeUndefined();
    expect(waitLineText({ kind: 'none' })).toBeUndefined();
  });

  it('invite à pédaler ou à courir selon le sport', () => {
    expect(waitLineText({ kind: 'pedal', sport: 'bike' })).toBe('Pédale pour partir');
    expect(waitLineText({ kind: 'pedal', sport: 'run' })).toBe('Cours pour partir');
  });

  it('dit que le monde se prépare', () => {
    expect(waitLineText({ kind: 'world' })).toBe('Le monde se prépare…');
  });

  it("nomme l'ami attendu", () => {
    expect(waitLineText({ kind: 'friend', name: 'Léa' })).toBe('En attente de Léa…');
  });

  it('reprend le texte de la notice', () => {
    expect(waitLineText({ kind: 'notice', text: 'Léa est déjà partie' })).toBe('Léa est déjà partie');
  });
});

describe('barState', () => {
  const cas: Array<[WaitLine, boolean, boolean]> = [
    [{ kind: 'starting' }, true, true],
    [{ kind: 'pedal', sport: 'bike' }, true, true],
    [{ kind: 'world' }, true, true],
    [{ kind: 'friend', name: 'Léa' }, true, true],
    [{ kind: 'going' }, true, false],
    [{ kind: 'none' }, false, false],
    [{ kind: 'notice', text: 'Oups' }, false, false],
  ];

  it.each(cas)('%j : departing %s, cancel %s', (line, departing, cancel) => {
    const state = barState(line);
    expect(state.departing).toBe(departing);
    expect(state.cancel).toBe(cancel);
    expect(state.text).toBe(waitLineText(line));
  });
});
