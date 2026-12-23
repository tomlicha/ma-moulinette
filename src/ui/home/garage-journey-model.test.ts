import { describe, expect, it } from 'vitest';
import { caption, cardLabel, linkPath, miniScreen, readJourney, screenFit } from './garage-journey-model';

/** Un compte factice : chaque sélecteur rend son élément, ou rien. */
function account(found: Record<string, { textContent: string; hidden?: boolean; unconfigured?: boolean; dataset?: { tone?: string } }>): ParentNode {
  const element = (e: (typeof found)[string]) => ({ ...e, hasAttribute: (name: string) => name === 'data-unconfigured' && !!e.unconfigured });
  return { querySelector: (sel: string) => (found[sel] ? element(found[sel]) : null) } as unknown as ParentNode;
}

describe('le trajet de l’ordinateur', () => {
  it('connecté : les cartes suivent les lignes du menu', () => {
    const j = readJourney(
      account({
        '.account-who b': { textContent: 'Tom L.' },
        '.account-status': { textContent: 'En ligne · seul pour l’instant', dataset: { tone: 'ok' } },
        '.account-menu-strava': { textContent: 'Strava connecté' },
        '.account-menu-intervals': { textContent: 'intervals.icu connecté' },
        '.account-menu-trainingpeaks': { textContent: 'Connecter TrainingPeaks' },
        '.account-menu-final-surge': { textContent: 'Final Surge' },
        '.account-menu-garmin': { textContent: 'Connecter Garmin Connect', hidden: true, unconfigured: true },
      }),
    );
    expect(j.account).toBe('in');
    expect(j.rider).toBe('Tom L.');
    expect(j.road).toEqual({ text: 'en ligne', tone: 'ok' });
    expect(j.cards.map((c) => `${c.side}:${c.id}:${c.state}`)).toEqual([
      'from:intervals:on',
      'from:trainingpeaks:off',
      'from:final-surge:unknown',
      'to:strava:on',
      'to:intervals:on',
    ]);
    expect(caption(j)).toBe('2 services reliés');
  });

  it('pas encore de réponse : la carte au nom seul, même si le menu cache encore sa ligne', () => {
    const j = readJourney(account({ '.account-who b': { textContent: 'T' }, '.account-menu-intervals': { textContent: 'intervals.icu', hidden: true }, '.account-menu-nolio': { textContent: 'Connecter Nolio', hidden: true } }));
    expect(j.cards.map((c) => `${c.side}:${c.id}:${c.state}`)).toEqual(['from:intervals:unknown', 'from:nolio:off', 'to:intervals:unknown', 'to:nolio:off']);
  });

  it('sans compte : huit cartes fermées', () => {
    const j = readJourney(account({ '.account-out': { textContent: '' } }));
    expect([j.account, j.cards.length, new Set(j.cards.map((c) => c.state))]).toEqual(['out', 8, new Set(['locked'])]);
  });

  it('sans serveur de comptes : rien', () => {
    expect(readJourney(account({}))).toMatchObject({ account: 'unavailable', cards: [] });
  });

  it('aucun carnet relié : on le propose', () => {
    const j = readJourney(account({ '.account-who b': { textContent: 'T' }, '.account-menu-strava': { textContent: 'Strava connecté' } }));
    expect(caption(j)).toBe('Relie ton carnet d’entraînement');
  });

  it('chaque carte dit son geste', () => {
    const card = { id: 'trainingpeaks', side: 'from', name: 'TrainingPeaks', note: '', state: 'off' } as const;
    expect(cardLabel(card)).toBe('Relier TrainingPeaks');
    expect(cardLabel({ ...card, state: 'on' })).toBe('Gérer TrainingPeaks, compte connecté');
    expect(cardLabel({ ...card, state: 'unknown' })).toBe('TrainingPeaks');
    expect(cardLabel({ ...card, state: 'locked' })).toBe('TrainingPeaks, après Strava');
  });

  it('le trait va de la carte au centre à gauche, du centre à la carte à droite', () => {
    const hub = { x: 430, y: 250, w: 140, h: 140 };
    expect(linkPath('from', { x: 26, y: 112, w: 334, h: 96 }, hub)).toEqual({ d: 'M360 160 C395 160 395 320 430 320', tip: { x: 430, y: 320 } });
    expect(linkPath('to', { x: 640, y: 112, w: 334, h: 96 }, hub)).toEqual({ d: 'M570 320 C605 320 605 160 640 160', tip: { x: 640, y: 160 } });
  });

  it('l’écran en miniature : une pastille par service, à la couleur du service, allumée s’il est relié', () => {
    const m = miniScreen(readJourney(account({ '.account-who b': { textContent: 'T' }, '.account-menu-strava': { textContent: 'Strava connecté' }, '.account-menu-intervals': { textContent: 'intervals.icu connecté' } })));
    expect(m.from).toEqual([{ color: '#1d4ed8', on: true }]);
    expect(m.to).toEqual([{ color: '#FC5200', on: true }, { color: '#1d4ed8', on: true }]);
  });

  it('l’écran se met à l’échelle de la dalle vue de près, ou passe en plein quand elle est trop petite', () => {
    const big = screenFit(1024, 620);
    expect([big.flat, Math.round(big.scale * 1000) / 1000]).toEqual([false, 1.023]);
    expect(screenFit(720, 440).flat).toBe(true);
  });
});
