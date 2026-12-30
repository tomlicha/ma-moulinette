'use strict';
// La coquille native (Capacitor, iPad et iPhone) : sans Web Bluetooth, le pont natif est posé au lancement et chargé à part.
// Un faux pont Capacitor (iOS) tient lieu de l'application native : « Chercher mon trainer » doit ouvrir le sélecteur de
// l'application, alimenté par le balayage du plugin, et « Annuler » l'arrête. La vraie coquille se vérifie sur l'appareil.
const { newContext, sleep, watchErrors, Steps } = require('../lib.cjs');

function fakeShell() {
  // Chromium a son Web Bluetooth : la WebView d'iOS n'en a pas.
  delete Navigator.prototype.bluetooth;
  delete navigator.bluetooth;
  const calls = (window.__nativeCalls = []);
  const listeners = new Map();
  const methods = (...names) => names.map((name) => ({ name, rtype: name === 'addListener' ? 'callback' : 'promise' }));
  window.webkit = { ...window.webkit, messageHandlers: { ...window.webkit?.messageHandlers, bridge: { postMessage() {} } } };
  window.Capacitor = {
    PluginHeaders: [
      { name: 'BluetoothLe', methods: methods('initialize', 'requestLEScan', 'stopLEScan', 'getDevices', 'addListener', 'removeListener') },
      { name: 'Moulinette', methods: methods('keepAwake', 'authenticate') },
    ],
    nativePromise: async (plugin, method) => {
      calls.push(`${plugin}.${method}`);
      if (method === 'requestLEScan') {
        setTimeout(() => listeners.get('onScanResult')?.({ device: { deviceId: 'E2E-1' }, localName: 'KICKR E2E', rssi: -50, uuids: ['00001826-0000-1000-8000-00805f9b34fb'] }), 50);
      }
      return method === 'getDevices' ? { devices: [] } : {};
    },
    nativeCallback: (plugin, method, options, callback) => {
      calls.push(`${plugin}.${method}`);
      listeners.set(options.eventName, callback);
      return Promise.resolve(options.eventName);
    },
  };
}

module.exports = async function coquille({ browser, url }) {
  const context = await newContext(browser, { viewport: { width: 1280, height: 800 } });
  await context.addInitScript(fakeShell);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  watchErrors(page, errors);
  await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: null, methods: { strava: true, dev: false } }) }));
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  await sleep(1500);
  await page.evaluate(() => (location.hash = '#appareils'));
  await sleep(600);

  const steps = new Steps((label) =>
    page.evaluate((label) => ({
      label,
      chooser: document.querySelector('.chooser-dialog')?.open ?? false,
      devices: [...document.querySelectorAll('.chooser-name')].map((e) => e.textContent).join(', '),
      scans: window.__nativeCalls.filter((c) => c === 'BluetoothLe.requestLEScan').length,
      stops: window.__nativeCalls.filter((c) => c === 'BluetoothLe.stopLEScan').length,
      state: document.getElementById('state').textContent.trim(),
      demo: document.getElementById('connect-sim').hidden ? '' : document.getElementById('connect-sim').textContent.trim(),
    }), label),
  );

  await steps.mark('au lancement', { chooser: false, scans: 0, state: 'Non connecté', demo: 'Mode démo (sans home trainer)' });
  await page.evaluate(() => document.getElementById('connect-ble').click());
  await page.waitForSelector('.chooser-name');
  await steps.mark('sélecteur de l’application', { chooser: true, devices: 'KICKR E2E', scans: (n) => n >= 1 });
  await page.click('.chooser-dialog button[type=submit]');
  await sleep(500);
  await steps.mark('annulé', { chooser: false, stops: (n) => n >= 1, state: 'Non connecté' });

  // Sans home trainer : le mode démo branche le trainer simulé, propre à l'application.
  await page.evaluate(() => document.getElementById('connect-sim').click());
  await page.waitForFunction(() => document.getElementById('state').textContent.trim() === 'Connecté');
  await steps.mark('mode démo', { state: 'Connecté', demo: '' });

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await context.close();
  return { trace: { errors, steps: steps.list }, failures };
};
