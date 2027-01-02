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
  // Mac : Chrome, Edge et les autres Chromium seulement. Safari n'a pas de Bluetooth web : l'application y affiche un écran qui envoie vers Chrome ou Edge (composition/browser-gate.ts).
  mac: { label: 'Mac (Chrome)', browser: 'chromium', touch: false, context: () => ({ viewport: { width: 1280, height: 800 }, screen: { width: 1440, height: 900 }, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36' }) },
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
function contextFor(asked = {}) {
  // La langue du navigateur de test est fixée : en anglais (le défaut), l'application proposerait de changer de langue.
  const options = { locale: 'fr-CA', ...asked };
  if (!active) return options;
  const { devices } = loadPlaywright();
  const kept = Object.fromEntries(Object.entries(options).filter(([k]) => !DEVICE_KEYS.includes(k)));
  const { defaultBrowserType, ...device } = active.context(devices);
  return { ...device, ...kept, ...(options.userAgent ? { userAgent: options.userAgent } : {}) };
}

/**
 * Les runners n'ont pas de GPU : une image de la vue 3D coûte de 1 à 3 s (mesuré en densité 2, profil mac), pendant
 * lesquelles la page ne répond pas au scénario. La scène n'est donc redessinée que toutes les 30 s (et à l'ouverture de
 * la sortie ou au changement de taille) ; l'interface, la simulation et les noms des coureurs continuent.
 */
const DRAW_EVERY_MS = 30_000;

/**
 * Densité de pixels des vues 3D (garage et route) pendant les scénarios : le processeur calcule chaque pixel. L'interface
 * garde celle de l'appareil. `fullResolution: true` : le scénario mesure la densité du canevas (`resolution`).
 */
const TEST_PIXEL_RATIO = 0.5;

/**
 * Un contexte neuf pour le profil actif ; sur iOS, l'application se croit installée (plein écran, sans invitation).
 * `fullRender: true` : le scénario teste la vue 3D, qui se redessine à chaque image comme chez le cycliste.
 */
async function newContext(browser, { fullRender = false, fullResolution = false, ...options } = {}) {
  const context = await browser.newContext(contextFor(options));
  if (!fullRender) await context.addInitScript((ms) => void (window.__moulinetteDrawEveryMs = ms), DRAW_EVERY_MS);
  if (!fullResolution) await context.addInitScript((ratio) => void (window.__moulinettePixelRatio = ratio), TEST_PIXEL_RATIO);
  // Le serveur de dev peut mettre plus de 5 s à servir une page (modules à transformer), surtout sur un runner de CI : les
  // navigations (goto, reload) ont un délai large, indépendant de celui des gestes que chaque scénario règle pour sa page.
  const newPage = context.newPage.bind(context);
  context.newPage = async (...args) => {
    const page = await newPage(...args);
    page.setDefaultNavigationTimeout(60_000);
    if (browser.browserType().name() === 'webkit') settleBeforeReload(page);
    // Plusieurs scénarios à la fois se partagent les processeurs du runner (`run.cjs --workers`) : un geste y prend plus de temps.
    // Les délais par défaut que les scénarios règlent (5 s) sont élargis d'autant ; ceux qu'ils passent à un appel restent les leurs.
    const factor = Number(process.env.E2E_TIMEOUT_FACTOR) || 1;
    if (factor !== 1) {
      const setDefaultTimeout = page.setDefaultTimeout.bind(page);
      page.setDefaultTimeout = (ms) => setDefaultTimeout(ms * factor);
    }
    return page;
  };
  // Un runner de CI n'a pas de radio : sans cela, le panneau « Bluetooth indisponible » couvrirait l'écran Appareils dans tous
  // les scénarios. Le scénario `bluetooth` pose ensuite son propre faux Bluetooth, qui l'emporte.
  await context.addInitScript(() => {
    if (navigator.bluetooth) navigator.bluetooth.getAvailability = async () => true;
  });
  if (active?.standalone) {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    });
  }
  return context;
}

/**
 * Sous WebKit, `page.reload()` attend que la page ait fini de charger ses modules. L'application en demande encore des centaines
 * après « load » (serveur de dev) ; les couper là finissait parfois en « Frame load interrupted ». Si cela arrive encore, le
 * message dit si la reprise d'index.html (`mm-recover`) a rechargé la page de son côté.
 */
function settleBeforeReload(page) {
  const reload = page.reload.bind(page);
  page.reload = async (options) => {
    // Une page qui ne se tait jamais (sortie en cours) est rechargée quand même.
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    try {
      return await reload(options);
    } catch (e) {
      const recovered = await page.evaluate(() => sessionStorage.getItem('mm-recover')).catch(() => 'illisible');
      throw new Error(`${e.message}\n(reprise d'index.html : ${recovered ?? 'non déclenchée'})`, { cause: e });
    }
  };
}

/** Playwright n'est pas une dépendance du projet (voir README.md) : on le charge à la demande. */
function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    console.error('Playwright est absent. Installation : npm i --no-save playwright && npx playwright install chromium');
    process.exit(2);
  }
}

/**
 * Ce que WebKit note tout seul et qui ne vient pas de l'application : la clé de viewport `interactive-widget` qu'il ignore,
 * et ce qu'un `reload()` ou une navigation du scénario interrompt (import de module, requête en vol).
 */
const WEBKIT_NOISE = /interactive-widget|Importing a module script failed|due to access control checks/;

/** Relève les erreurs de la page dans `errors`, sans le bruit propre à WebKit. */
function watchErrors(page, errors) {
  const keep = (text) => {
    if (page.context().browser()?.browserType().name() === 'webkit' && WEBKIT_NOISE.test(text)) return;
    errors.push(text);
  };
  page.on('pageerror', (e) => keep('pageerror: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && keep('console.error: ' + m.text()));
}

/**
 * Attend que la vue 3D soit construite (ligne « rendu 3D : » du journal) : 5 s sous Chromium, plus de 20 s sous WebKit en rendu
 * logiciel, davantage encore sur un runner de CI. Un scénario dont le temps compte (Lucie qui roule, un groupe créé « en
 * retard » pour arriver à 300 m d'un carrefour, selon l'horloge murale) doit l'attendre AVANT de lancer son chronomètre.
 */
async function waitForRender(page, ms = 150_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await page.evaluate(() => /rendu 3D : /.test(document.getElementById('log')?.innerText ?? ''))) return true;
    await sleep(500);
  }
  return false;
}

/**
 * Va à un écran de l'application, et attend qu'il soit affiché : `hashchange` arrive plus tard, et sur un poste chargé un
 * délai fixe laisse passer un clic avant lui (l'écran Appareils relit alors la radio et efface l'explication attendue).
 */
async function goToView(page, view, timeout = 15_000) {
  await page.evaluate((v) => (location.hash = '#' + v), view);
  await page.waitForFunction((v) => document.querySelector(`[data-view="${v}"]`)?.hidden === false, view, { timeout });
}

/** Une capture d'écran jointe aux traces : jamais une raison de faire échouer un scénario (le rendu logiciel d'un runner peut en dépasser le délai). */
async function screenshot(page, file) {
  try {
    await page.screenshot({ path: file, timeout: 15_000 });
  } catch (e) {
    console.log(`  (capture ${path.basename(file)} abandonnée : ${String(e.message).split('\n')[0]})`);
  }
}

/** Réponse de l'adresse : `{ ok, detail }`, où `detail` dit le code HTTP reçu ou l'erreur réseau (pour comprendre un serveur muet). */
function ping(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve({ ok: res.statusCode === 200, detail: `HTTP ${res.statusCode}` });
    });
    req.on('error', (e) => resolve({ ok: false, detail: `${e.code ?? ''} ${e.message}`.trim() }));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve({ ok: false, detail: 'délai de 1,5 s dépassé' });
    });
  });
}

/**
 * Lance le serveur de dev Vite sur ce port ; `stop()` l'arrête. Adresse explicite en IPv4 (`127.0.0.1`, pas `localhost`) : dans
 * le conteneur Playwright de la CI, Vite et le client Node ne résolvent pas `localhost` pareil (Vite écoute là où le ping reçoit
 * ECONNREFUSED, constaté le 2 décembre 2026 : « Vite ne répond pas » sur les 16 jobs). En cas d'échec, l'erreur dit ce que Vite a écrit et ce que l'adresse a répondu. */
async function startServer(port) {
  // `vite/bin/vite.js` n'est pas dans les `exports` du paquet : on le désigne par son chemin.
  const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  const keep = (chunk) => (output = (output + chunk).slice(-4000));
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  const url = `http://127.0.0.1:${port}/`;
  const report = (last) => `\n  dernière réponse de ${url} : ${last?.detail ?? 'aucune'}\n  sortie de Vite :\n${output.trim().replace(/^/gm, '    ') || '    (rien)'}`;
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < 30_000) {
    if (child.exitCode !== null) throw new Error(`Vite s'est arrêté (code ${child.exitCode}) : port ${port} déjà pris ?${report(last)}`);
    last = await ping(url);
    if (last.ok) return { url, pid: child.pid, stop: () => child.kill() };
    await sleep(250);
  }
  child.kill();
  throw new Error(`Vite ne répond pas${report(last)}`);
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
  watchErrors(page, errors);
  page.on('crash', () => console.log('    (la page a planté)'));
  page.on('dialog', async (d) => {
    dialogs.push(`${d.type()}: ${d.message()}`);
    await (d.type() === 'prompt' ? d.accept('Bloc test') : d.accept());
  });
  await page.route('**/api/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: null, methods: { strava: true, dev: false } }) }),
  );
  // Le serveur de dev peut mettre plus de 5 s à servir la première page (modules à transformer) : délai plus large que celui des gestes.
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  return { page, errors, dialogs };
}

/**
 * Décale `Date.now()` de la page : l'enregistrement de la sortie (app/ride-export.ts) date ses échantillons avec elle. Reculer
 * avant de brancher le trainer, puis revenir à 0, donne une sortie de `seconds` secondes sans les attendre. Les minuteries ne
 * bougent pas. À ne pas mettre dans un enregistrement déjà commencé : il ne prend pas d'échantillon antérieur au dernier.
 */
async function backdateClock(page, seconds) {
  await page.evaluate((ms) => {
    const real = (window.__e2eRealNow ??= Date.now.bind(Date));
    Date.now = () => real() - ms;
  }, seconds * 1000);
}

/** Au-delà, l'attente avant une étape est écrite au journal : de quoi voir où part le temps d'un scénario. */
const SLOW_STEP_S = 15;

/**
 * Relevé des étapes d'un scénario. `mark(label, expect)` prend un instantané, le garde, et vérifie l'attente :
 * un objet `{ champ: valeur | RegExp | (valeur) => booléen }`, ou une fonction `(instantané, précédent, relevé) => message d'erreur | undefined`.
 */
class Steps {
  constructor(snapshot) {
    this.snapshot = snapshot;
    this.list = [];
    this.failures = [];
    this.since = Date.now();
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

  /**
   * Comme `mark`, mais reprend l'instantané jusqu'à ce qu'il remplisse l'attente (un objet), `ms` au plus : pour une valeur
   * qui peut s'effacer entre deux lectures (page figée par la 3D). L'instantané vérifié est celui qui l'a remplie.
   */
  async markWhen(label, expect, ms = 60_000) {
    const end = Date.now() + ms;
    let snap = await this.snapshot(label);
    while (unmet(label, snap, expect).length && Date.now() < end) {
      await sleep(200);
      snap = await this.snapshot(label);
    }
    return this.mark(label, expect, snap);
  }

  async mark(label, expect, taken) {
    const previous = this.last;
    let snap;
    try {
      snap = taken ?? (await this.snapshot(label));
    } catch (e) {
      // Une page qui plante (WebKit sur un runner chargé) ne dit pas où : on nomme les deux étapes entre lesquelles elle est tombée.
      e.message = `entre « ${previous?.label ?? 'le début'} » et « ${label} » : ${e.message}`;
      throw e;
    }
    this.list.push(snap);
    const seconds = Math.round((Date.now() - this.since) / 1000);
    if (seconds >= SLOW_STEP_S) console.log(`    · ${seconds} s avant « ${label} »`);
    this.since = Date.now();
    if (!expect) return snap;
    if (typeof expect === 'function') {
      const problem = expect(snap, previous, this);
      if (problem) this.fail(`« ${label} » : ${problem}`);
      return snap;
    }
    for (const message of unmet(label, snap, expect)) this.fail(message);
    return snap;
  }
}

/** Les attentes `{ champ: valeur | RegExp | (valeur) => booléen }` qu'un instantané ne remplit pas, une phrase chacune. */
function unmet(label, snap, expect) {
  return Object.entries(expect).flatMap(([key, want]) => {
    const got = snap[key];
    const ok = want instanceof RegExp ? typeof got === 'string' && want.test(got) : typeof want === 'function' ? want(got) : got === want;
    return ok ? [] : [`« ${label} » : ${key} = ${JSON.stringify(got)}, attendu ${want instanceof RegExp ? want : typeof want === 'function' ? 'une valeur acceptée' : JSON.stringify(want)}`];
  });
}

/**
 * Sur l'accueil, le compte (Strava, intégrations) est dans l'ordinateur du garage (docs/design/accueil-garage.md) : ouvre
 * son panneau, si l'accueil est affiché et que le panneau est fermé. Ailleurs, rien : le compte est dans l'en-tête.
 */
async function openComputer(page) {
  const onHome = await page.evaluate(() => !document.querySelector('[data-view="accueil"]').hidden);
  if (!onHome) return;
  if (!(await page.evaluate(() => document.getElementById('garage-computer').hasAttribute('data-open')))) {
    await page.locator('[data-spot="computer"]').click({ timeout: 30_000 });
  }
  // La caméra arrivée devant l'écran, puis l'écran apparu (la scène 3D peut prendre du temps sans carte graphique).
  await page.waitForFunction(() => {
    const panel = document.getElementById('garage-computer');
    return panel.hasAttribute('data-open') && panel.hasAttribute('data-arrived') && panel.getAnimations({ subtree: true }).length === 0;
  }, null, { timeout: 30_000 });
}

/**
 * Le compte relié, là où le cycliste le voit : sur l'accueil, la carte Strava de l'ordinateur est allumée ; ailleurs, la
 * pastille du compte est dans l'en-tête.
 */
async function openAccount(page) {
  await openComputer(page);
  const onHome = await page.evaluate(() => !document.querySelector('[data-view="accueil"]').hidden);
  await page.locator(onHome ? '#garage-computer [data-service="strava"][data-state="on"]' : '.account-chip:visible').first().waitFor();
}

/** Ouvre la fenêtre d'un service : sur l'accueil, sa carte dans l'ordinateur ; ailleurs, sa ligne du menu du compte. */
async function openService(page, id) {
  const onHome = await page.evaluate(() => !document.querySelector('[data-view="accueil"]').hidden);
  if (onHome) {
    await openComputer(page);
    // Un service à deux cartes (intervals.icu, Nolio) : la première, celle d'où viennent les séances.
    await page.locator(`#garage-computer [data-service="${id}"]`).first().click();
    return;
  }
  await page.locator('.account-chip:visible').first().click();
  await page.locator(`.account-menu:visible [data-act="${id}"]`).click();
}

module.exports = { backdateClock, openComputer, openAccount, openService, ROOT, sleep, loadPlaywright, startServer, openPage, newContext, watchErrors, waitForRender, goToView, screenshot, PROFILES, useProfile, activeProfile, contextFor, Steps };
