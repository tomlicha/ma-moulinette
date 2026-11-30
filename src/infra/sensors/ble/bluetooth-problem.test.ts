import { describe, expect, it } from 'vitest';
import { bluetoothGuide, problemFromError } from './bluetooth-problem';

const MAC = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/158.0' };
const WINDOWS = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/158.0' };
const ANDROID = { userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/158.0' };
const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' };
const LINUX = { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/158.0' };

describe('problemFromError', () => {
  it.each(['Web Bluetooth API globally disabled.', 'Access to the feature "bluetooth" is disallowed by permissions policy.'])('interdit : %s', (m) => {
    expect(problemFromError(m)).toBe('blocked');
  });
  it.each(['Bluetooth adapter not available.', 'Bluetooth adapter is off', 'le navigateur a refusé la recherche Bluetooth (code 2)'])('radio inutilisable : %s', (m) => {
    expect(problemFromError(m)).toBe('off');
  });
  it.each(['GATT Server is disconnected. Cannot retrieve services.', 'pas de réponse en 20 s', 'User cancelled the requestDevice() chooser.'])(
    'une panne d’appareil ou un geste ne dit rien de la radio : %s',
    (m) => expect(problemFromError(m)).toBeUndefined(),
  );
});

describe('bluetoothGuide', () => {
  it('propose les réglages du système sur Mac et sous Windows', () => {
    expect(bluetoothGuide('off', MAC).settingsUrl).toBe('x-apple.systempreferences:com.apple.BluetoothSettings');
    expect(bluetoothGuide('off', WINDOWS).settingsUrl).toBe('ms-settings:bluetooth');
  });
  it.each([ANDROID, IPHONE, LINUX, { ...MAC, maxTouchPoints: 5 }])('ailleurs, des étapes sans lien : %o', (env) => {
    const guide = bluetoothGuide('off', env);
    expect(guide.settingsUrl).toBeUndefined();
    expect(guide.steps).toHaveLength(3);
  });
  it('sur Mac, deux vraies captures et un lien vers les autorisations', () => {
    const guide = bluetoothGuide('off', MAC);
    expect(guide.steps.map((x) => x.photo)).toEqual(['mac-reglages', 'mac-confidentialite', undefined]);
    expect(guide.permissionUrl).toBe('x-apple.systempreferences:com.apple.preference.security?Privacy_Bluetooth');
  });
  it.each([WINDOWS, ANDROID, IPHONE, LINUX, { ...MAC, maxTouchPoints: 5 }])('ailleurs, ni capture de Mac ni lien d’autorisation : %o', (env) => {
    const guide = bluetoothGuide('off', env);
    expect(guide.steps.some((x) => x.photo)).toBe(false);
    expect(guide.permissionUrl).toBeUndefined();
  });
  it('chaque étape a son dessin et sa phrase', () => {
    expect(bluetoothGuide('off', MAC).steps.map((x) => x.art)).toEqual(['switch', 'permission', 'restart']);
    expect(bluetoothGuide('off', WINDOWS).steps.map((x) => x.art)).toEqual(['switch', 'adapter', 'back']);
    expect(bluetoothGuide('blocked', MAC).steps.map((x) => x.art)).toEqual(['address', 'restart', 'managed']);
  });
  it('bloqué par le navigateur : l’adresse du réglage à copier', () => {
    const guide = bluetoothGuide('blocked', WINDOWS);
    expect(guide.title).toMatch(/bloque/);
    expect(guide.copyAddress).toBe('chrome://settings/content/bluetoothDevices');
    expect(guide.settingsUrl).toBeUndefined();
  });
});
