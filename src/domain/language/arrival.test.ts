import { describe, expect, it } from 'vitest';
import { deviceLanguage, onArrival, pathLanguage, type Arrival } from './arrival.ts';

const visit = (extra: Partial<Arrival> = {}): Arrival => ({ page: 'fr', chosen: undefined, device: ['en-US'], installed: false, declined: false, ...extra });

describe('pathLanguage', () => {
  it('lit la langue dans l’adresse, le français partout ailleurs', () => {
    expect(['/', '/en/', '/de', '/es/privacidad', '/engage', '/enfin/'].map(pathLanguage)).toEqual(['fr', 'en', 'de', 'es', 'fr', 'fr']);
  });
});

describe('deviceLanguage', () => {
  it('prend la première langue de l’appareil que l’application parle, quelle que soit la région', () => {
    expect(deviceLanguage(['it-IT', 'de-CH', 'en'])).toBe('de');
    expect(deviceLanguage(['fr-CA', 'en-CA'])).toBe('fr');
    expect(deviceLanguage(['EN'])).toBe('en');
    expect(deviceLanguage(['it', 'ja'])).toBeUndefined();
    expect(deviceLanguage([])).toBeUndefined();
  });
});

describe('onArrival', () => {
  it('dans le navigateur, propose la langue de l’appareil sans rien basculer', () => {
    expect(onArrival(visit())).toEqual({ offer: 'en' });
  });

  it('ne propose rien à un appareil en français ou dans une langue inconnue', () => {
    expect(onArrival(visit({ device: ['fr-FR', 'en'] }))).toBeUndefined();
    expect(onArrival(visit({ device: ['ja-JP'] }))).toBeUndefined();
  });

  it('ne repropose pas après un refus', () => {
    expect(onArrival(visit({ declined: true }))).toBeUndefined();
  });

  it('installée ou dans la coquille, suit la langue de l’appareil', () => {
    expect(onArrival(visit({ installed: true, device: ['es-ES'] }))).toEqual({ go: 'es' });
    expect(onArrival(visit({ installed: true, declined: true }))).toEqual({ go: 'en' });
    expect(onArrival(visit({ installed: true, device: ['fr-FR'] }))).toBeUndefined();
  });

  it('un choix fait l’emporte, d’où qu’on arrive', () => {
    expect(onArrival(visit({ chosen: 'de' }))).toEqual({ go: 'de' });
    expect(onArrival(visit({ chosen: 'fr', page: 'en', installed: true }))).toEqual({ go: 'fr' });
    expect(onArrival(visit({ chosen: 'en', page: 'en' }))).toBeUndefined();
    expect(onArrival(visit({ chosen: 'fr' }))).toBeUndefined();
  });

  it('sur l’adresse d’une langue, sans choix, on reste', () => {
    expect(onArrival(visit({ page: 'de', installed: true }))).toBeUndefined();
    expect(onArrival(visit({ page: 'de' }))).toBeUndefined();
  });
});
