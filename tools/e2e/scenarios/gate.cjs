'use strict';
// L'écran qui envoie vers un navigateur qui a le Bluetooth : Safari sur Mac → Chrome ou Edge ; Safari (ou Chrome) sur
// iPhone et iPad → Bluefy (bouton qui l'ouvre, lien App Store), ou l'extension Safari beacio. Une extension arrivée
// après le chargement retire l'écran et démarre l'application. Bluefy lui-même (Bluetooth présent) entre dans l'application, sans
// guide d'installation sur iPhone (l'écran d'accueil l'ouvrirait dans Safari). Échap ne ferme pas l'écran.
// L'écran est rétabli pour ces essais (`mamoulinette.dev.gate`) : les navigateurs pilotés passent outre sinon.
// Captures dans `.e2e/gate-*.png` ; iPhone en plein écran 844 × 390 (CLAUDE.md).
const path = require('node:path');
const { ROOT, sleep, Steps, screenshot } = require('../lib.cjs');

const API = { status: 200, contentType: 'application/json', body: JSON.stringify({ user: null, methods: { strava: true, dev: false } }) };

module.exports = async function gate({ playwright, browser, url }) {
  const d = playwright.devices;
  const cases = [
    { name: 'mac-safari', ctx: { ...d['Desktop Safari'], viewport: { width: 1280, height: 800 } }, bluetooth: false, want: 'chrome' },
    { name: 'iphone-safari', ctx: { ...d['iPhone 13 landscape'], viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } }, bluetooth: false, want: 'bluefy' },
    { name: 'ipad-safari', ctx: { ...d['iPad Pro 11 landscape'], viewport: { width: 1194, height: 834 }, screen: { width: 1194, height: 834 } }, bluetooth: false, want: 'bluefy' },
    { name: 'iphone-bluefy', ctx: { ...d['iPhone 13 landscape'], viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } }, bluetooth: true, want: null },
  ];
  const errors = [];
  let steps;
  const list = [];
  const failures = [];

  for (const c of cases) {
    const { defaultBrowserType, ...options } = c.ctx;
    const context = await browser.newContext(options);
    await context.addInitScript(({ bluetooth, iphone }) => {
      localStorage.setItem('mamoulinette.dev.gate', '1');
      // Le Bluetooth du navigateur d'essai est retiré (Safari) ou imité (Bluefy).
      delete Navigator.prototype.bluetooth;
      if (bluetooth) Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async () => { throw new Error('aucun'); } } });
      // Comme sur un vrai iPhone, aucun navigateur n'a le plein écran : c'est là que le guide d'installation s'afficherait.
      if (iphone) delete Element.prototype.requestFullscreen;
    }, { bluetooth: c.bluetooth, iphone: c.name.startsWith('iphone') });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', (e) => errors.push(`${c.name} pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/interactive-widget/.test(m.text()) && errors.push(`${c.name} console.error: ${m.text()}`));
    await page.route('**/api/**', (r) => r.fulfill(API));
    await page.goto(url, { waitUntil: 'load' });
    await sleep(1500);
    await page.keyboard.press('Escape');
    await sleep(200);

    steps = new Steps((label) =>
      page.evaluate((label) => {
        const g = document.querySelector('dialog.bg');
        const card = g?.querySelector('.bg-card')?.getBoundingClientRect();
        return {
          label,
          open: g?.open ?? false,
          target: g?.dataset.target ?? null,
          title: g?.querySelector('h1')?.textContent ?? null,
          store: g?.querySelector('[data-g="store"]')?.getAttribute('href') ?? null,
          url: g?.querySelector('input')?.value ?? null,
          bluefy: g?.querySelector('[data-g="open"]')?.getAttribute('href') ?? null,
          beacio: g?.querySelector('[data-g="beacio"]')?.getAttribute('href') ?? null,
          // Tout tient dans l'écran (pas de défilement) ; sur iPhone, bord à bord.
          fits: g ? g.scrollHeight <= g.clientHeight + 1 : null,
          edgeToEdge: card ? card.left === 0 && card.top === 0 && Math.round(card.width) === innerWidth : null,
          installShown: document.getElementById('install-hint') ? !document.getElementById('install-hint').hidden : null,
          home: !!document.querySelector('[data-view="accueil"]') && !g,
        };
      }, label),
    );
    if (c.want === 'chrome') {
      await steps.mark(`${c.name} : Chrome ou Edge`, { open: true, target: 'chrome', title: /Chrome ou Edge/, store: null, fits: true });
    } else if (c.want === 'bluefy') {
      await steps.mark(`${c.name} : Bluefy, lien App Store`, {
        open: true,
        target: 'bluefy',
        title: /Bluefy/,
        store: /^https:\/\/apps\.apple\.com\/app\/id\d+$/,
        url: (u) => typeof u === 'string' && u.startsWith('http'),
        fits: true,
        bluefy: /^bluefy:\/\/open\?url=http/,
        beacio: /^https:\/\/apps\.apple\.com\/app\/id\d+$/,
        ...(c.name.startsWith('iphone') ? { edgeToEdge: true } : {}),
      });
    } else {
      await steps.mark(`${c.name} : application, sans guide d'installation`, { open: false, home: true, installShown: false });
    }
    await screenshot(page, path.join(ROOT, '.e2e', `gate-${c.name}.png`)); // jamais une raison d'échec : un runner chargé la rend lente
    if (c.want === 'bluefy') {
      // L'extension arrive après le chargement, sous son propre nom : l'écran se retire, l'application démarre.
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'beacio', { configurable: true, value: { __beacio: true, requestDevice: async () => { throw new Error('aucun'); } } });
      });
      await sleep(2000);
      await steps.mark(`${c.name} : extension Safari arrivée, application démarrée`, { open: false, home: true });
    }
    list.push(...steps.list);
    failures.push(...steps.failures);
    await context.close();
  }

  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: list }, failures };
};
