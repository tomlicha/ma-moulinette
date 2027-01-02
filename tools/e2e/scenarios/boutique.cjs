'use strict';
// La boutique du vestiaire (docs/superpowers/specs/2026-12-31-boutique-design.md) : un carnet semé donne 1 700 gouttes. Au
// garage, La Classique s'essaie sans rien enregistrer puis s'achète en deux touchers (il reste 200) ; les roues sont hors de
// portée (« Il manque 600 gouttes »). Ni l'une ni les autres ne sont chargées au lancement ; l'achat est gardé après un
// rechargement, « Ta tenue » (ancien menu) dit le même solde, et une sortie au trainer simulé part avec. Sans scène au
// garage, l'achat se fait dans « Ta tenue ». Captures `.e2e/boutique-<profil>-*.png`.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

const CLASSIC = 'velo-classique';
const WHEELS = 'roues-carbone';

/** Dix jours de mars, sans date à défi : neuf à trois heures (180 gouttes, le plafond) et un à 80 minutes. */
function seed() {
  return Array.from({ length: 10 }, (_, i) => {
    const day = `2026-03-${String(2 + i).padStart(2, '0')}`;
    const startMs = Date.parse(`${day}T12:00:00Z`);
    const s = (i < 9 ? 180 : 80) * 60;
    return {
      v: 1, id: `boutique${i}`, startMs, endMs: startMs + s * 1000, updatedAt: startMs, day, startMinute: 720,
      movingS: s, pedalingS: s, distanceM: 20_000, climbM: 0, workKj: 500, load: 60, ftpW: 200, massKg: 75,
      best: { s5: 20, s60: 15, s300: 10, s1200: 5 }, maxSpeedKmh: 40, spinS: 0, togetherS: 0, courseId: 'col', roads: [], workouts: [], simulated: false,
    };
  });
}

module.exports = async function boutique({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  page.setDefaultTimeout(60_000);
  const profile = activeProfile()?.name ?? 'desktop';
  const shot = (name) => screenshot(page, path.join(ROOT, '.e2e', `boutique-${profile}-${name}.png`));
  const models = [];
  page.on('request', (r) => {
    if (r.url().includes('?import')) return; // le serveur de dev sert aussi le fichier comme module : ce n'est pas le modèle
    const m = /\/(bike-classic|wheels-deep)(?:-[\w-]+)?\.glb/.exec(r.url());
    if (m) models.push(m[1]);
  });
  await page.evaluate((rides) => {
    for (const ride of rides) localStorage.setItem(`mamoulinette.ride.${ride.id}`, JSON.stringify(ride));
    localStorage.setItem('mamoulinette.rides', JSON.stringify({ owner: null, rev: 0, ids: rides.map((r) => r.id), dirty: [] }));
  }, seed());
  models.length = 0;
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('[data-view="accueil"] .home')?.dataset.garage, null, { timeout: 60_000 });
  await sleep(800);
  const inGarage = await page.evaluate(() => document.querySelector('.home').dataset.garage === 'ready');

  const waitFor = async (fn, arg, ms = 60_000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await page.evaluate(fn, arg)) return true;
      await sleep(150);
    }
    return false;
  };
  const press = (selector) => page.evaluate((selector) => document.querySelector(selector)?.click(), selector);

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const vis = (el) => !!el && el.checkVisibility() && el.getBoundingClientRect().width > 0;
      const screen = document.querySelector('dialog.wardrobe-screen[open]');
      const root = screen ?? document.getElementById('garage-wardrobe');
      const body = root.querySelector('.gw-body');
      const buy = root.querySelector('[data-c="buy"]');
      const saved = JSON.parse(localStorage.getItem('mamoulinette.wardrobe') ?? '{"outfit":{}}');
      const pieces = [...root.querySelectorAll('.gw-piece')].filter(vis);
      return {
        label,
        balance: root.querySelector('.drops-balance')?.textContent ?? '',
        balanceShown: vis(root.querySelector('.drops-balance')),
        pieces: pieces.map((e) => e.dataset.piece).join(','),
        prices: pieces.map((e) => e.querySelector('.gw-price')?.textContent ?? '').join(','),
        buy: vis(buy) ? buy.textContent : '',
        buyDisabled: vis(buy) ? buy.disabled : null,
        inside: vis(buy) ? buy.getBoundingClientRect().bottom <= innerHeight + 1 && buy.getBoundingClientRect().right <= innerWidth + 1 : true,
        fits: body.scrollHeight <= body.clientHeight + 1,
        photos: [...root.querySelectorAll('.gw-art')].every((a) => !a.classList.contains('gw-wait')),
        outfit: Object.entries(saved.outfit).sort().map(([k, v]) => `${k}:${v}`).join(','),
        bought: Object.entries(saved.bought ?? {}).sort().map(([k, v]) => `${k}:${v}`).join(','),
      };
    }, label),
  );
  const settled = async () => {
    await waitFor(() => [...document.querySelectorAll('#garage-wardrobe .gw-art, dialog.wardrobe-screen[open] .gw-art')].every((a) => !a.classList.contains('gw-wait')));
    await sleep(600);
  };

  const bikeGroup = async (root) => {
    await press(`${root} .gw-switch[aria-label="Partie"] button[data-key="bike"]`);
    await settled();
  };
  /** Essai, achat en deux touchers et roues hors de portée, au garage (`garage`) ou sans lui (`ecran`). */
  async function shop(name, root, wait) {
    const slot = async (id) => {
      await press(`${root} .gw-slot[data-slot="${id}"]`);
      await wait();
    };
    const piece = async (id) => {
      await press(`${root} .gw-piece[data-piece="${id}"]`);
      await wait();
    };
    const buy = async () => {
      await press(`${root} [data-c="buy"]`);
      await wait();
    };
    await slot('bike');
    await steps.markWhen('La Classique à vendre', { balance: /^1\s700 gouttes$/, balanceShown: true, pieces: `origine,velo-triathlon,${CLASSIC}`, prices: /^,,1\s500 gouttes$/, buy: '', fits: true });
    await piece(CLASSIC);
    await steps.markWhen('essayer ne garde rien', { buy: /^Acheter · 1\s500 gouttes$/, buyDisabled: false, inside: true, outfit: '', bought: '' });
    await shot(`${name}-essai`);
    await buy();
    await steps.markWhen('« Acheter » arme sans rien acheter', { buy: 'Confirmer l’achat', outfit: '', bought: '' });
    await buy();
    await steps.markWhen('La Classique achetée et portée', { balance: /^200 gouttes$/, balanceShown: true, buy: '', outfit: `bike:${CLASSIC}`, bought: `${CLASSIC}:1500`, prices: ',,' });
    await shot(`${name}-achete`);
    await slot('wheels');
    await piece(WHEELS);
    await steps.markWhen('les roues sont hors de portée', { buy: /^Il manque 600 gouttes$/, buyDisabled: true, inside: true, outfit: `bike:${CLASSIC}`, fits: true });
    await shot(`${name}-roues`);
  }

  // Personne ne les porte : ni le vélo ni les roues ne sont chargés au lancement.
  if (models.length) steps.fail(`modèles de la boutique chargés au lancement : ${[...new Set(models)].join(', ')}`);

  // L'ancien menu est retenu : après un rechargement la page y est déjà, et la scène du garage ne se charge pas.
  const classic = () => page.evaluate(() => document.documentElement.dataset.home === 'classic');
  const openCloset = async () => {
    if (!(await classic())) await press('#home-style-chip');
    await waitFor(() => document.documentElement.dataset.home === 'classic');
    await press('#home-rider-open');
    await page.waitForSelector('dialog.progress-screen[open]');
    await press('dialog.progress-screen [data-p="outfit"]');
    await page.waitForSelector('dialog.wardrobe-screen[open]');
    await sleep(800);
    await bikeGroup('dialog.wardrobe-screen');
  };

  if (inGarage) {
    await page.locator('[data-spot="wardrobe"]').click();
    await waitFor(() => document.getElementById('garage-wardrobe').hasAttribute('data-open') && document.getElementById('garage-wardrobe').getAnimations().length === 0);
    await bikeGroup('#garage-wardrobe');
    await shop('garage', '#garage-wardrobe', settled);
    for (const m of ['bike-classic', 'wheels-deep']) if (!models.includes(m)) steps.fail(`le modèle ${m} n’a pas été chargé à l’essai`);
    await page.keyboard.press('Escape');
    await sleep(1000);
  } else {
    console.log('  garage sans scène : la boutique se vérifie dans « Ta tenue »');
    await openCloset();
    await shop('ecran', 'dialog.wardrobe-screen', settled);
  }

  // L'achat et la tenue tiennent après un rechargement.
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.home === 'classic' || document.querySelector('[data-view="accueil"] .home')?.dataset.garage, null, { timeout: 60_000 });
  await sleep(800);
  await openCloset();
  await press('dialog.wardrobe-screen .gw-slot[data-slot="wheels"]');
  await settled();
  await press(`dialog.wardrobe-screen .gw-piece[data-piece="${WHEELS}"]`);
  await steps.markWhen('« Ta tenue » après rechargement', { balance: /^200 gouttes$/, balanceShown: true, buy: /^Il manque 600 gouttes$/, buyDisabled: true, inside: true, outfit: `bike:${CLASSIC}`, bought: `${CLASSIC}:1500` });
  await shot('tenue');
  await press('dialog.wardrobe-screen [data-w="close"]');
  await press('dialog.progress-screen [data-p="back"]');
  if (inGarage) await press('#home-style-chip');

  // On part avec : trainer simulé, la route dessine La Classique.
  await sleep(800);
  await page.evaluate(() => document.getElementById('connect-sim')?.click());
  await sleep(1500);
  await page.evaluate(() => (location.hash = '#sortie'));
  await sleep(8000);
  await shot('sortie');
  await steps.mark('partie avec', { outfit: `bike:${CLASSIC}` });

  await page.context().close();
  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: steps.list }, failures };
};
