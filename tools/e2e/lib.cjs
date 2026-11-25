'use strict';
// Outils communs des scénarios de bout en bout : serveur de dev, page pilotée, relevé des étapes.
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Les cinq appareils de la couverture (CLAUDE.md, « Tests : chaque fonctionnalité, sur les cinq appareils »).
 * `browser` : le moteur à lancer ; `context(devices)` : les options du contexte. Les mobiles sont en plein écran, sans bordures
 * (taille de l'écran, jamais la fenêtre réduite du navigateur), et se déclarent « installés » sur iOS (`standalone`), pour que
 * l'invitation à installer ne couvre pas l'écran.
 */
const PROFILES = {
  desktop: { label: 'desktop', browser: 'chromium', touch: false, context: () => ({ viewport: { width: 1280, height: 800 } }) },
  // `safariGate: false` : sans Bluetooth, Safari sur Mac s'arrête sur l'écran « Ouvre-la dans Chrome ou Edge » ; ce profil
  // passe outre pour vérifier le reste de l'application dans WebKit (src/composition/browser-gate.ts).
  mac: { label: 'Mac (Safari)', browser: 'webkit', touch: false, safariGate: false, context: (d) => ({ ...d['Desktop Safari'], viewport: { width: 1280, height: 800 }, screen: { width: 1280, height: 800 }, deviceScaleFactor: 2 }) },
  pixel9: { label: 'Pixel 9', browser: 'chromium', touch: true, context: (d) => ({ ...d['Pixel 9 landscape'], viewport: { width: 915, height: 412 }, screen: { width: 915, height: 412 } }) },
  iphone13: { label: 'iPhone 13', browser: 'webkit', touch: true, standalone: true, context: (d) => ({ ...d['iPhone 13 landscape'], viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } }) },
  ipad: { label: 'iPad', browser: 'webkit', touch: true, standalone: true, context: (d) => ({ ...d['iPad Pro 11 landscape'], viewport: { width: 1194, height: 834 }, screen: { width: 1194, height: 834 } }) },
};

/** Profil demandé par `--profile` (rien : chaque scénario garde son appareil d'origine). */
let active = null;
const useProfile = (name) => { active = name ? { name, ...PROFILES[name] } : null; };
const activeProfile = () => active;
const DEVICE_KEYS = ['viewport', 'screen', 'deviceScaleFactor', 'isMobile', 'hasTouch', 'defaultBrowserType'];

/** Les options du contexte : celles du scénario, ou, avec un profil actif, celles de l'appareil (le reste, comme `userAgent`, est gardé). */
function contextFor(options = {}) {
  if (!active) return options;
  const { devices } = loadPlaywright();
  const kept = Object.fromEntries(Object.entries(options).filter(([k]) => !DEVICE_KEYS.includes(k)));
  const { defaultBrowserType, ...device } = active.context(devices);
  return { ...device, ...kept, ...(options.userAgent ? { userAgent: options.userAgent } : {}) };
}

/** Un contexte neuf pour le profil actif ; sur iOS, l'application se croit installée (plein écran, sans invitation). */
async function newContext(browser, options = {}) {
  const context = await browser.newContext(contextFor(options));
  if (active?.safariGate === false) {
    await context.addInitScript(() => localStorage.setItem('mamoulinette.dev.safari', '1'));
  }
  if (active?.standalone) {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    });
  }
  return context;
}

/** Les appareils d'un scénario qui en parcourt plusieurs : le profil actif seul, sinon sa liste d'origine. */
const profilesOr = (own) => (active ? [{ ...own[0], name: active.label, __active: true }] : own);

/** Playwright n'est pas une dépendance du projet (voir README.md) : on le charge à la demande. */
function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    console.error('Playwright est absent. Installation : npm i --no-save playwright && npx playwright install chromium');
    process.exit(2);
  }
}

function ping(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

/** Lance le serveur de dev Vite sur ce port ; `stop()` l'arrête. */
async function startServer(port) {
  // `vite/bin/vite.js` n'est pas dans les `exports` du paquet : on le désigne par son chemin.
  const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [vite, '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  const url = `http://localhost:${port}/`;
  const t0 = Date.now();
  while (Date.now() - t0 < 30_000) {
    if (child.exitCode !== null) throw new Error(`Vite s'est arrêté (port ${port} déjà pris ?)`);
    if (await ping(url)) return { url, stop: () => child.kill() };
    await sleep(250);
  }
  child.kill();
  throw new Error('Vite ne répond pas');
}

/**
 * Ouvre la page dans un contexte neuf (stockage vide). Le serveur de comptes est simulé : visiteur déconnecté, comme en
 * ligne sans session. Les boîtes de dialogue sont acceptées et notées.
 */
async function openPage(browser, contextOptions, url) {
  const context = await newContext(browser, contextOptions);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  const dialogs = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push('console.error: ' + m.text()));
  page.on('dialog', async (d) => {
    dialogs.push(`${d.type()}: ${d.message()}`);
    await (d.type() === 'prompt' ? d.accept('Bloc test') : d.accept());
  });
  await page.route('**/api/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: null, methods: { strava: true, dev: false } }) }),
  );
  await page.goto(url, { waitUntil: 'load' });
  return { page, errors, dialogs };
}

/**
 * Relevé des étapes d'un scénario. `mark(label, expect)` prend un instantané, le garde, et vérifie l'attente :
 * un objet `{ champ: valeur | RegExp | (valeur) => booléen }`, ou une fonction `(instantané, précédent, relevé) => message d'erreur | undefined`.
 */
class Steps {
  constructor(snapshot) {
    this.snapshot = snapshot;
    this.list = [];
    this.failures = [];
  }

  get last() {
    return this.list[this.list.length - 1];
  }

  byLabel(label) {
    return this.list.find((s) => s.label === label);
  }

  fail(message) {
    this.failures.push(message);
  }

  async mark(label, expect) {
    const previous = this.last;
    const snap = await this.snapshot(label);
    this.list.push(snap);
    if (!expect) return snap;
    if (typeof expect === 'function') {
      const problem = expect(snap, previous, this);
      if (problem) this.fail(`« ${label} » : ${problem}`);
      return snap;
    }
    for (const [key, want] of Object.entries(expect)) {
      const got = snap[key];
      const ok = want instanceof RegExp ? typeof got === 'string' && want.test(got) : typeof want === 'function' ? want(got) : got === want;
      if (!ok) this.fail(`« ${label} » : ${key} = ${JSON.stringify(got)}, attendu ${want instanceof RegExp ? want : typeof want === 'function' ? 'une valeur acceptée' : JSON.stringify(want)}`);
    }
    return snap;
  }
}

module.exports = { ROOT, sleep, loadPlaywright, startServer, openPage, newContext, PROFILES, useProfile, activeProfile, contextFor, Steps };
