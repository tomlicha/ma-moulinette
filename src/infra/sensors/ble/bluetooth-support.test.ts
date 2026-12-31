import { describe, expect, it } from 'vitest';
import {
  BLUEFY_APP_STORE, bluefyLink,
  browserToOpen,
  isAppleMobile,
  isBluetoothBrowserOnApple,
  isMacSafari,
  noBluetoothHint,
  noBluetoothStatus,
} from './bluetooth-support';

const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const MAC_SAFARI = IPAD_DESKTOP; // même chaîne : seul maxTouchPoints les distingue
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAC_EDGE = `${MAC_CHROME} Edg/131.0.0.0`;
const MAC_FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const CHROME_IOS = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';

describe('Bluetooth absent', () => {
  it('reconnaît iPad (même en mode ordinateur), iPhone et Chrome sur iPad', () => {
    expect(isAppleMobile({ userAgent: IPAD_DESKTOP, maxTouchPoints: 5 })).toBe(true);
    expect(isAppleMobile({ userAgent: IPHONE })).toBe(true);
    expect(isAppleMobile({ userAgent: CHROME_IOS })).toBe(true);
    expect(isAppleMobile({ userAgent: IPAD_DESKTOP, maxTouchPoints: 0 })).toBe(false); // un vrai Mac
  });

  it('renvoie vers Bluefy sur iPad et iPhone, jamais vers Chrome ; vers Chrome ou Edge ailleurs', () => {
    expect(noBluetoothStatus({ userAgent: CHROME_IOS })).toContain('Bluefy');
    expect(noBluetoothHint({ userAgent: IPHONE })).toContain('Bluefy');
    expect(noBluetoothHint({ userAgent: IPHONE })).not.toMatch(/ouvre .* dans Chrome/i);
    expect(noBluetoothStatus({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/130' })).toContain('Chrome ou Edge');
  });

  it('reconnaît Safari sur Mac, pas Chrome, Edge ou Firefox sur Mac, ni un iPad en mode ordinateur', () => {
    expect(isMacSafari({ userAgent: MAC_SAFARI, maxTouchPoints: 0 })).toBe(true);
    expect(isMacSafari({ userAgent: MAC_SAFARI, maxTouchPoints: 5 })).toBe(false);
    expect(isMacSafari({ userAgent: MAC_CHROME, maxTouchPoints: 0 })).toBe(false);
    expect(isMacSafari({ userAgent: MAC_EDGE, maxTouchPoints: 0 })).toBe(false);
    expect(isMacSafari({ userAgent: MAC_FIREFOX, maxTouchPoints: 0 })).toBe(false);
  });

  it('envoie Safari sur Mac vers Chrome, iPad et iPhone vers Bluefy, et seulement sans Bluetooth', () => {
    expect(browserToOpen({ userAgent: MAC_SAFARI, maxTouchPoints: 0 }, false)).toBe('chrome');
    expect(browserToOpen({ userAgent: MAC_SAFARI, maxTouchPoints: 0 }, true)).toBeUndefined();
    expect(browserToOpen({ userAgent: MAC_SAFARI, maxTouchPoints: 5 }, false)).toBe('bluefy'); // iPad en mode ordinateur
    expect(browserToOpen({ userAgent: IPHONE }, false)).toBe('bluefy');
    expect(browserToOpen({ userAgent: CHROME_IOS }, false)).toBe('bluefy');
    expect(browserToOpen({ userAgent: IPHONE }, true)).toBeUndefined(); // Bluefy, coquille native
    expect(browserToOpen({ userAgent: MAC_FIREFOX, maxTouchPoints: 0 }, false)).toBeUndefined();
    expect(BLUEFY_APP_STORE).toMatch(/^https:\/\/apps\.apple\.com\//);
  });

  it('le lien qui ouvre la page dans Bluefy encode toute l’adresse', () => {
    expect(bluefyLink('https://exemple.test/a?b=1&c=2')).toBe('bluefy://open?url=https%3A%2F%2Fexemple.test%2Fa%3Fb%3D1%26c%3D2');
  });

  it('dans Bluefy, pas de guide d’installation : l’écran d’accueil ouvrirait Safari, sans Bluetooth', () => {
    expect(isBluetoothBrowserOnApple({ userAgent: IPHONE }, true, false)).toBe(true);
    expect(isBluetoothBrowserOnApple({ userAgent: IPHONE }, true, true)).toBe(false); // coquille native
    expect(isBluetoothBrowserOnApple({ userAgent: IPHONE }, false, false)).toBe(false); // Safari
    expect(isBluetoothBrowserOnApple({ userAgent: MAC_CHROME, maxTouchPoints: 0 }, true, false)).toBe(false);
  });

  it('dit à Safari sur Mac que le manque vient d’Apple et l’envoie vers Chrome ou Edge sur ce Mac', () => {
    const mac = { userAgent: MAC_SAFARI, maxTouchPoints: 0 };
    expect(noBluetoothStatus(mac)).toContain('Safari');
    expect(noBluetoothStatus(mac)).toContain('sur ce Mac');
    expect(noBluetoothHint(mac)).toContain('Chrome ou Edge');
    expect(noBluetoothHint(mac)).not.toContain('Android');
  });
});

// Le bouton « Trainer simulé » est réservé au développement (domain/devices/simulator-access.ts) : le promettre à un
// cycliste sans Bluetooth, c'est l'envoyer chercher un bouton qu'il n'a pas.
describe('sans Bluetooth, aucun message ne promet le trainer simulé', () => {
  it.each([
    ['iPhone', IPHONE],
    ['Safari sur Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15'],
    ['Firefox', 'Mozilla/5.0 (X11; Linux x86_64) Firefox/130'],
  ])('%s', (_nom, userAgent) => {
    expect(noBluetoothHint({ userAgent })).not.toMatch(/simulé/);
    expect(noBluetoothStatus({ userAgent })).not.toMatch(/simulé/);
    for (const message of [noBluetoothHint({ userAgent }), noBluetoothStatus({ userAgent })]) expect(message).not.toContain('..');
  });
});
