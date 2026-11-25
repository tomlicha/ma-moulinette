import { describe, expect, it } from 'vitest';
import { isAppleMobile, isMacSafari, mustSwitchBrowser, noBluetoothHint, noBluetoothStatus } from './bluetooth-support';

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

  it('renvoie vers l’application iOS sur iPad, vers Chrome ailleurs', () => {
    expect(noBluetoothStatus({ userAgent: CHROME_IOS })).toContain('application iOS');
    expect(noBluetoothHint({ userAgent: IPHONE })).not.toContain('Chrome');
    expect(noBluetoothStatus({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/130' })).toContain('Chrome ou Edge');
  });

  it('reconnaît Safari sur Mac, pas Chrome, Edge ou Firefox sur Mac, ni un iPad en mode ordinateur', () => {
    expect(isMacSafari({ userAgent: MAC_SAFARI, maxTouchPoints: 0 })).toBe(true);
    expect(isMacSafari({ userAgent: MAC_SAFARI, maxTouchPoints: 5 })).toBe(false);
    expect(isMacSafari({ userAgent: MAC_CHROME, maxTouchPoints: 0 })).toBe(false);
    expect(isMacSafari({ userAgent: MAC_EDGE, maxTouchPoints: 0 })).toBe(false);
    expect(isMacSafari({ userAgent: MAC_FIREFOX, maxTouchPoints: 0 })).toBe(false);
  });

  it('ferme la porte à Safari sur Mac seulement, et seulement sans Bluetooth', () => {
    expect(mustSwitchBrowser({ userAgent: MAC_SAFARI, maxTouchPoints: 0 }, false)).toBe(true);
    expect(mustSwitchBrowser({ userAgent: MAC_SAFARI, maxTouchPoints: 0 }, true)).toBe(false);
    expect(mustSwitchBrowser({ userAgent: MAC_SAFARI, maxTouchPoints: 5 }, false)).toBe(false); // iPad
    expect(mustSwitchBrowser({ userAgent: IPHONE }, false)).toBe(false);
    expect(mustSwitchBrowser({ userAgent: MAC_FIREFOX, maxTouchPoints: 0 }, false)).toBe(false);
  });

  it('dit à Safari sur Mac que le manque vient d’Apple et l’envoie vers Chrome ou Edge sur ce Mac', () => {
    const mac = { userAgent: MAC_SAFARI, maxTouchPoints: 0 };
    expect(noBluetoothStatus(mac)).toContain('Safari');
    expect(noBluetoothStatus(mac)).toContain('sur ce Mac');
    expect(noBluetoothHint(mac)).toContain('Chrome ou Edge');
    expect(noBluetoothHint(mac)).not.toContain('Android');
  });
});
