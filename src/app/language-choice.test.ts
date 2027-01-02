import { describe, expect, it } from 'vitest';
import type { KeyValueStore } from '../shared/util/key-value-store.ts';
import { LanguageChoice, type LanguageChoiceDeps } from './language-choice.ts';

const memoryStore = (): KeyValueStore => {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};

const make = ({ path = '/', search = '', hash = '', ...extra }: Partial<LanguageChoiceDeps> & { path?: string; search?: string; hash?: string } = {}) => {
  const went: string[] = [];
  const store = extra.store ?? memoryStore();
  const at = { pathname: path, search, hash };
  const choice = new LanguageChoice({ store, at, device: ['en-GB'], installed: false, go: (url) => went.push(url), ...extra });
  return { choice, went, store, at };
};

describe('LanguageChoice', () => {
  it('propose sans naviguer', () => {
    const { choice, went } = make();
    expect(choice.arrive()).toEqual({ offer: 'en' });
    expect(went).toEqual([]);
  });

  it('part à l’adresse de la langue en gardant paramètres et écran', () => {
    const { choice, went } = make({ installed: true, search: '?strava=ok', hash: '#accueil' });
    expect(choice.arrive()).toEqual({ leaving: true });
    expect(went).toEqual(['/en/?strava=ok#accueil']);
  });

  it('part depuis l’écran affiché au moment du choix', () => {
    const { choice, went, at } = make();
    at.hash = '#accueil';
    choice.choose('es');
    expect(went).toEqual(['/es/#accueil']);
  });

  it('garde le choix et va à son adresse', () => {
    const { choice, went, store } = make({ path: '/en/' });
    choice.choose('de');
    expect(went).toEqual(['/de/']);
    expect(make({ store }).choice.arrive()).toEqual({ leaving: true });
  });

  it('revient au français à la racine', () => {
    const { choice, went, store } = make({ path: '/en/' });
    choice.choose('fr');
    expect(went).toEqual(['/']);
    expect(make({ store, installed: true }).choice.arrive()).toEqual({});
  });

  it('choisir la langue affichée la garde sans recharger', () => {
    const { choice, went } = make({ path: '/es/' });
    choice.choose('es');
    expect(went).toEqual([]);
    expect(choice.current).toBe('es');
  });

  it('retient le refus de la proposition', () => {
    const { choice, store } = make();
    choice.decline();
    expect(make({ store }).choice.arrive()).toEqual({});
  });

  it('ignore une valeur gardée qui n’est pas une langue', () => {
    const store = memoryStore();
    store.setItem('mamoulinette.lang', 'xx');
    expect(make({ store }).choice.arrive()).toEqual({ offer: 'en' });
  });
});
