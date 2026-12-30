'use strict';
// Bluefy sur iPad : un navigateur iOS qui ajoute Web Bluetooth par-dessus WebKit, avec une API minimale (pas de
// `BluetoothUUID`, ni `getDevices`, ni `watchAdvertisements`, `writeValue` seul, UUID en majuscules). La page reçoit ce
// faux Bluefy et un faux KICKR FTMS : pas d'écran d'arrêt, connexion par « Rechercher un trainer », mesures, ERG écrit
// sur le Control Point, puis après rechargement, le trainer connu et la reconnexion à la main.
// Dans le moteur de Safari : `npm run e2e -- bluefy --profile ipad` ; sans profil, l'iPad est imité dans Chromium.
const lib = require('../lib.cjs');
const { sleep, Steps } = lib;
// `newContext` applique le profil d'appareil choisi (--profile) là où lib.cjs le fournit.
const newContext = lib.newContext ?? ((browser, options) => browser.newContext(options));

/** Exécuté dans la page avant tout script : le Bluetooth de Bluefy, réduit à ce que l'on suppose de lui. */
function fakeBluefy() {
  const BASE = '-0000-1000-8000-00805F9B34FB';
  const full = (u) => (typeof u === 'number' ? u.toString(16).padStart(8, '0').toUpperCase() + BASE : String(u).toUpperCase());
  const record = (window.__bluefy = { requests: 0, writes: [], subscriptions: [] });
  const notFound = (what) => Object.assign(new Error(`${what} introuvable`), { name: 'NotFoundError' });

  class Char extends EventTarget {
    constructor(uuid, o) {
      super();
      this.uuid = full(uuid);
      this.o = o;
      this.value = null;
      this.properties = { read: !!o.read, write: !!o.onWrite, writeWithoutResponse: false, notify: !!o.notify, indicate: !!o.onWrite };
    }
    async readValue() {
      if (!this.o.read) throw Object.assign(new Error('lecture refusée'), { name: 'NotSupportedError' });
      return new DataView(Uint8Array.from(this.o.read).buffer);
    }
    async writeValue(data) {
      const b = [...new Uint8Array(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength)];
      record.writes.push(b);
      this.o.onWrite?.(b, this);
    }
    async startNotifications() {
      record.subscriptions.push(this.uuid);
      this.o.onSubscribe?.(this);
      return this;
    }
    emit(bytes) {
      this.value = new DataView(Uint8Array.from(bytes).buffer);
      this.dispatchEvent(new Event('characteristicvaluechanged'));
    }
  }
  class Service {
    constructor(uuid, chars) {
      this.uuid = full(uuid);
      this.chars = chars;
    }
    async getCharacteristic(u) {
      const c = this.chars.find((x) => x.uuid === full(u));
      if (!c) throw notFound(`caractéristique ${full(u)}`);
      return c;
    }
  }
  const text = (s) => [...new TextEncoder().encode(s)];

  // Indoor Bike Data : vitesse 30 km/h, cadence 90 tr/min, 180 W, quatre fois par seconde.
  record.watts = 180; // mis à 0 par le scénario `bluetooth` : un trainer qui annonce 0 W alors qu'on pédale
  let stream;
  const bikeData = new Char(0x2ad2, {
    notify: true,
    onSubscribe: (c) => {
      clearInterval(stream);
      stream = setInterval(() => c.emit([0x44, 0x00, 0xb8, 0x0b, 0xb4, 0x00, record.watts, 0x00]), 250);
    },
  });
  const controlPoint = new Char(0x2ad9, { onWrite: (b, c) => setTimeout(() => c.emit([0x80, b[0], 0x01]), record.ackMs ?? 20) });
  const feature = new Char(0x2acc, { read: [0, 0, 0, 0, 0x08, 0x20, 0, 0] }); // ERG + SIM
  const services = [
    new Service(0x1826, [feature, bikeData, controlPoint]),
    new Service(0x180a, [new Char(0x2a29, { read: text('Wahoo Fitness') }), new Char(0x2a24, { read: text('KICKR CORE') })]),
  ];

  const device = new EventTarget();
  record.drop = () => device.gatt.disconnect(); // coupure venue de l'appareil (scénario `bluetooth`)
  device.id = 'bluefy-kickr';
  device.name = 'KICKR CORE BF01';
  const server = {
    device,
    connected: false,
    async connect() {
      server.connected = true;
      return server;
    },
    disconnect() {
      if (!server.connected) return;
      server.connected = false;
      clearInterval(stream);
      device.dispatchEvent(new Event('gattserverdisconnected'));
    },
    async getPrimaryServices() {
      return services;
    },
    async getPrimaryService(u) {
      const s = services.find((x) => x.uuid === full(u));
      if (!s) throw notFound(`service ${full(u)}`);
      return s;
    },
  };
  device.gatt = server;

  record.dim = []; // appels à l'assombrissement de l'écran, propre à Bluefy
  record.refuse = undefined; // code avec lequel la recherche est rejetée, comme constaté sur iPad (2)
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: {
      setScreenDimEnabled(enabled) {
        record.dim.push(enabled);
      },
      async getAvailability() {
        return true;
      },
      async requestDevice() {
        record.requests++;
        if (record.refuse !== undefined) throw record.refuse;
        return device;
      },
    },
  });
}

module.exports = bluefy;
bluefy.fakeBluefy = fakeBluefy; // le scénario `bluetooth` réutilise ce faux trainer

async function bluefy({ playwright, browser, url }) {
  const ipad = playwright.devices['iPad Pro 11 landscape'];
  const context = await newContext(browser, { ...ipad, viewport: { width: 1194, height: 834 }, screen: { width: 1194, height: 834 } });
  await context.addInitScript(fakeBluefy);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  // WebKit signale la clé `interactive-widget` de la balise viewport, qu'il ignore : du bruit du moteur.
  page.on('console', (m) => m.type() === 'error' && !/interactive-widget/.test(m.text()) && errors.push('console.error: ' + m.text()));
  await page.route('**/api/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: null, methods: { strava: true, dev: false } }) }),
  );
  await page.goto(url, { waitUntil: 'load' });
  await sleep(1500);

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const text = (id) => page.evaluate((id) => document.getElementById(id)?.textContent?.trim() ?? null, id);
  async function waitFor(check, ms = 8000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await check()) return;
      await sleep(100);
    }
  }

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const t = (id) => document.getElementById(id)?.textContent?.trim() ?? null;
      const blocked = (id) => document.getElementById(id)?.getAttribute('aria-disabled') === 'true';
      const log = document.getElementById('log')?.textContent ?? '';
      return {
        label,
        gate: !!document.querySelector('dialog.bg'),
        support: t('support'),
        connectBlocked: blocked('connect-ble'),
        state: t('state'),
        known: t('trainer-known'),
        caps: t('caps'),
        recall: t('recall-note'),
        erg: t('erg-send'),
        requests: window.__bluefy.requests,
        writes: JSON.stringify(window.__bluefy.writes),
        identified: /Identifié : .*pilotage FTMS/.test(log),
        measuring: /Indoor Bike Data/.test(document.getElementById('raw')?.textContent ?? '') || window.__bluefy.subscriptions.includes('00002AD2-0000-1000-8000-00805F9B34FB'),
      };
    }, label),
  );

  await steps.mark('chargé dans Bluefy', { gate: false, support: 'Web Bluetooth disponible.', connectBlocked: false, state: 'Non connecté' });

  const dim = await page.evaluate(() => window.__bluefy.dim);
  if (dim[0] !== false) steps.fail(`écran : Bluefy n’a pas été prié de le garder allumé (${JSON.stringify(dim)})`);

  // La recherche refusée par un simple code : une phrase et un guide, pas « 2 ».
  await page.evaluate(() => (window.__bluefy.refuse = 2));
  await lib.goToView(page, 'appareils');
  await sleep(300);
  await click('connect-ble');
  await waitFor(() => page.evaluate(() => !!document.querySelector('#bt-alert[open]')));
  const refused = await page.evaluate(() => ({
    guide: document.querySelector('#bt-alert[open] #bt-alert-steps')?.textContent ?? null,
    log: document.getElementById('log')?.textContent ?? '',
  }));
  if (!/mets-le à jour/.test(refused.guide ?? '')) steps.fail(`recherche refusée : guide absent (${refused.guide})`);
  if (!/refusé la recherche Bluetooth \(code 2\)/.test(refused.log)) steps.fail('recherche refusée : le journal ne dit pas le code');
  await click('bt-alert-close');
  await page.evaluate(() => ((window.__bluefy.refuse = undefined), (window.__bluefy.requests = 0)));

  await click('connect-ble');
  await waitFor(async () => (await text('state')) === 'Connecté');
  await steps.mark('KICKR choisi et connecté', { state: 'Connecté', requests: 1, caps: /ERG/, identified: true, measuring: true });

  // ERG pendant une sortie libre : la consigne part sur le Control Point FTMS par `writeValue`.
  await click('ride-toggle');
  await sleep(1500);
  await page.evaluate(() => {
    const e = document.getElementById('erg');
    e.value = '150';
    e.dispatchEvent(new Event('change'));
  });
  await click('erg-send');
  await waitFor(() => page.evaluate(() => window.__bluefy.writes.some((w) => w[0] === 0x05)));
  await steps.mark('ERG 150 W engagé', (s) =>
    /\[5,150,0\]/.test(s.writes) ? undefined : `pas de consigne 150 W écrite sur le Control Point (${s.writes})`,
  );
  await click('ride-toggle');
  await sleep(500);
  await page.evaluate(() => document.querySelector('#recap')?.close?.());

  // Sans `getDevices`, Bluefy ne retrouve pas le trainer au lancement : la page le dit, et « Reconnecter » suffit.
  // Recharger pendant que la vue 3D charge encore ses modules coupe leurs requêtes, et WebKit compte ces coupures en erreurs.
  await lib.waitForRender(page);
  await page.reload({ waitUntil: 'load' });
  await sleep(2000);
  await steps.mark('rechargé : trainer connu, reconnexion à la main', {
    gate: false,
    state: 'Non connecté',
    known: /KICKR CORE BF01/,
    recall: /ne retrouve pas les appareils seul/,
  });
  await click('connect-ble');
  await waitFor(async () => (await text('state')) === 'Connecté');
  await steps.mark('reconnecté d’un clic', { state: 'Connecté', requests: 1 });

  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);
  const raw = await page.evaluate(() => document.getElementById('log')?.textContent ?? '');
  const log = raw.split('\n').filter(Boolean).map((l) => l.replace(/^\d\d:\d\d:\d\d\s+/, ''));
  await context.close();
  return { trace: { errors, steps: steps.list, log }, failures: steps.failures };
}
