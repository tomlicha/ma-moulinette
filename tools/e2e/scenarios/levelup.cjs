'use strict';
// La barre de niveau du HUD et la fête d'un passage de niveau (docs/design/hud.md), carnet pré-rempli et trainer simulé qui
// compte (__moulinetteSimulatedCounts, serveur de dev seulement) : la barre avant le départ, le niveau 2 passé en route au
// premier record, la carte et ses trois pièces sans rien recouvrir, devant un carrefour, rendue après un bandeau de défi,
// une seule fois ; hors de l'écran de la sortie, elle attend ; sans animations, la carte seule ; l'arrêt l'emporte ; en
// séance, rien ne recouvre le message ; en course à pied, pas de barre.
// La date est fixée (`NOW`) : des défis du calendrier (Noël, la Saint-Sylvestre, l'aube) changeraient les points.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, waitForRender, Steps } = require('../lib.cjs');
const { ordinaryDay } = require('../days.cjs');

const NOW = Date.parse('2026-10-14T12:00:00Z');
const RIDE_STOP = 'Arrêter la sortie';
// Sans carte graphique (runner de CI), la première image de la vue 3D fige la page : sur le profil mac (densité 2), la sortie
// a mis plus de 15 s à démarrer et la fête plus de 3 s à se retirer. Les attentes finissent dès que c'est fait.
const START_MS = 90_000;
const RETIRE_MS = 20_000;
const LIBRARY = [{ id: 'longue', name: 'longue', updatedAt: 1, blocks: [{ type: 'steady', durationS: 900, power: 0.6 }] }];
const MESSAGE = 'Mouline à 95 tours et garde les épaules relâchées jusqu’à la fin du bloc, puis récupère tranquillement avant le suivant.';

/** Trois sorties de quelques jours, 90 points en tout, aux petits meilleurs : la suivante bat le record sur 5 s (+25). */
function seed() {
  return [9, 6, 3].map((ago, i) => {
    const startMs = NOW - ago * 86_400_000;
    const day = ordinaryDay(new Date(startMs).toISOString().slice(0, 10));
    return {
      v: 1, id: `vieux${i}`, startMs, endMs: startMs + 1_800_000, updatedAt: startMs, day, startMinute: 720,
      movingS: 1800, pedalingS: 1750, distanceM: 14_000, climbM: 0, workKj: 270, load: 30, ftpW: 200, massKg: 75,
      best: { s5: 20, s60: 15, s300: 10, s1200: 5 }, maxSpeedKmh: 42, spinS: 0, togetherS: 0, courseId: 'col', roads: [], workouts: [], simulated: false,
    };
  });
}

module.exports = async function levelup({ browser, url }) {
  const profile = activeProfile()?.name ?? 'desktop';
  const failures = [];
  const traces = [];

  async function play(label, options, body) {
    const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 }, ...options }, url);
    await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());
    await page.addInitScript((now) => {
      window.__moulinetteSimulatedCounts = true;
      // L'horloge murale repart de `now` et avance normalement : la sortie s'y compte.
      const real = Date.now.bind(Date);
      const offset = now - real();
      Date.now = () => real() + offset;
    }, NOW);
    await page.evaluate(({ rides, library }) => {
      for (const ride of rides) localStorage.setItem(`mamoulinette.ride.${ride.id}`, JSON.stringify(ride));
      localStorage.setItem('mamoulinette.rides', JSON.stringify({ owner: null, rev: 0, ids: rides.map((r) => r.id), dirty: [] }));
      localStorage.setItem('mamoulinette.workouts', JSON.stringify(library));
    }, { rides: seed(), library: LIBRARY });
    await page.reload();
    await page.waitForSelector('#home-rider-open.chip-level', { state: 'attached', timeout: 60_000 });

    const steps = new Steps((step) =>
      page.evaluate((step) => {
        const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
        const q = (s) => document.querySelector(s);
        const bar = q('#hud .hud-center .hud-level');
        const card = q('#hud .hud-party');
        const r = shown(card) ? card.getBoundingClientRect() : undefined;
        const touching = (selector) => {
          const other = q(selector);
          if (!r || !shown(other)) return false;
          const o = other.getBoundingClientRect();
          return o.left < r.right - 1 && o.right > r.left + 1 && o.top < r.bottom - 1 && o.bottom > r.top + 1;
        };
        const center = q('#hud .hud-center').getBoundingClientRect();
        const inBar = bar && shown(bar) ? bar.getBoundingClientRect() : undefined;
        const canvas = q('#hud .hp-canvas');
        return {
          label: step,
          bar: inBar ? [...bar.querySelectorAll('[data-lv="from"], [data-lv="to"], [data-lv="left"]')].map((e) => e.textContent).join(' | ') : '',
          // Entière dans le bloc central, et la piste a encore de quoi se voir.
          barFits: inBar ? inBar.left >= center.left - 1 && inBar.right <= center.right + 1 && bar.querySelector('.hl-track').getBoundingClientRect().width >= 40 : null,
          // La fête en cours, même si l'écran de la sortie n'est pas montré.
          playing: card ? !card.hidden : false,
          party: r ? card.querySelector('[data-hp="title"]').textContent : '',
          note: r ? card.querySelector('[data-hp="note"]').textContent : '',
          pieces: r ? card.querySelectorAll('.hp-piece').length : 0,
          inView: r ? r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 : null,
          cut: r ? card.scrollHeight > card.clientHeight + 2 || card.scrollWidth > card.clientWidth + 2 : null,
          over: ['#hud .hud-center', '#hud .hud-left', '#hud .hud-bottom', '#hud .hud-challenge', '#hud .hud-message', '#ride-menu-open', '#near'].filter(touching).join(' '),
          canvas: !!canvas,
          // Le canevas des confettis laisse voir la route et le HUD.
          veil: canvas ? getComputedStyle(canvas).backgroundColor : '',
        };
      }, step),
    );
    const click = (selector) => page.evaluate((selector) => document.querySelector(selector)?.click(), selector);
    const toggle = () => page.evaluate(() => document.getElementById('ride-toggle')?.textContent?.trim());
    async function until(check, ms) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await check()) return true;
        await sleep(250);
      }
      return false;
    }
    const capture = (name) => screenshot(page, path.join(ROOT, '.e2e', `levelup-${name}-${profile}.png`));
    const go = (hash) => page.evaluate((hash) => (location.hash = hash), hash);
    /** Attend la vue 3D (elle couvre le HUD tant qu'elle se prépare), branche le trainer simulé et roule. */
    async function ride(workout) {
      await waitForRender(page);
      await click('#connect-sim');
      await until(() => page.evaluate(() => document.getElementById('state')?.textContent?.trim() === 'Connecté'), 10_000);
      if (workout) {
        await click(`[data-wo="lib:${workout}"]`);
        await sleep(300);
        await click('#wo-start');
        await sleep(500);
      }
      const asked = Date.now();
      await go('#sortie');
      if (!(await until(async () => (await toggle()) === RIDE_STOP, START_MS))) steps.fail(`${label} : la sortie ne démarre pas`);
      else console.log(`  (${label} : sortie démarrée en ${Math.round((Date.now() - asked) / 1000)} s)`);
    }
    /** La fête à l'écran, son apparition finie. */
    async function party() {
      const since = Date.now(); let on = true;
      (async () => { while (on) { console.log('DIAG ' + Math.round((Date.now() - since) / 1000) + ' s ' + (await page.evaluate(async () => { let n = 0; const t = performance.now(); while (performance.now() - t < 3000) { await new Promise(requestAnimationFrame); n++; } return JSON.stringify({ ips: +(n / ((performance.now() - t) / 1000)).toFixed(2), hud: document.querySelector('#hud .hud-left')?.innerText.replace(/\s+/g, ' '), bar: document.querySelector('#hud .hud-level')?.innerText.replace(/\s+/g, ' '), voile: [...document.querySelectorAll('[data-view="sortie"] [class*=loading], [data-view="sortie"] [class*=prep]')].map((e) => e.className + ':' + e.hidden).join(), carrefour: document.querySelector('#hud [data-h="junction"]')?.hidden }); }).catch((e) => e.message.split('\n')[0]))); await sleep(12000); } })();
      try {
      await page.waitForSelector('#hud .hud-party:not([hidden])', { state: 'attached', timeout: 420_000 });
      await sleep(500);
      } finally { on = false; console.log('DIAG fête après ' + Math.round((Date.now() - since) / 1000) + ' s'); }
    }
    const hidden = () => page.evaluate(() => document.querySelector('#hud .hud-party').hidden);

    await body({ page, steps, go, until, ride, party, hidden, capture });
    if (errors.length) steps.fail(`${label} : erreurs de la page : ${errors.join(' | ')}`);
    await page.context().close();
    failures.push(...steps.failures);
    traces.push(...steps.list);
  }

  await play('fête', {}, async ({ page, steps, go, until, ride, party, hidden, capture }) => {
    await go('#sortie');
    await page.waitForSelector('#hud .hud-level', { state: 'attached', timeout: 30_000 });
    await sleep(500);
    await steps.mark('avant le départ', { bar: 'Niv. 1 | Niv. 2 | 10 pts', barFits: true, playing: false, canvas: false });
    await ride();
    await party();
    await steps.mark('niveau 2 passé en route', { party: 'Niveau 2 !', note: 'À choisir à l’arrivée', pieces: 3, inView: true, cut: false, over: '', canvas: true, veil: 'rgba(0, 0, 0, 0)', bar: /^Niv\. 2 \| Niv\. 3/ });
    // Un carrefour affiché passe devant, aussitôt. D'un seul geste : le HUD se repeint plusieurs fois par seconde.
    const masked = await page.evaluate(() => {
      const junction = document.querySelector('#hud [data-h="junction"]');
      const was = junction.hidden;
      junction.hidden = false;
      const result = getComputedStyle(document.querySelector('#hud .hud-party')).visibility === 'hidden';
      junction.hidden = was;
      return result;
    });
    if (!masked) steps.fail('la carte reste devant un carrefour');
    // Un défi réussi au même moment : la fête se retire, puis revient entière.
    const banner = (shown) =>
      page.evaluate((shown) => {
        const up = !document.querySelector('#hud .hud-party').hidden;
        document.querySelector('#hud .hud-challenge').hidden = !shown;
        return up;
      }, shown);
    if (!(await banner(true))) steps.fail('la fête est finie avant le bandeau de défi');
    if (!(await until(hidden, RETIRE_MS))) steps.fail('la fête ne se retire pas devant un bandeau de défi');
    await banner(false);
    await party();
    await steps.mark('la fête revient après le bandeau', { party: 'Niveau 2 !', pieces: 3, over: '' });
    await capture('fete');
    if (!(await until(hidden, 20_000))) steps.fail('la fête ne s’efface pas');
    await steps.mark('après la fête', { playing: false, canvas: false, bar: /^Niv\. 2 \| Niv\. 3/, barFits: true });
    await capture('apres');
    if (await until(async () => !(await hidden()), 15_000)) steps.fail('le même niveau est fêté deux fois');
  });

  await play('écran quitté, sans animations', { reducedMotion: 'reduce' }, async ({ page, steps, go, until, ride, party, hidden, capture }) => {
    await ride();
    // Parti sur l'accueil avant le passage : la fête attend le retour à la sortie.
    await go('#accueil');
    if (!(await until(() => page.evaluate(() => document.querySelector('#hud [data-lv="from"]')?.textContent === 'Niv. 2'), 120_000))) steps.fail('le niveau 2 ne passe pas');
    await sleep(2500);
    await steps.mark('hors de l’écran de la sortie : pas de fête', { playing: false });
    await go('#sortie');
    await party();
    await steps.mark('animations réduites : la carte seule', { party: 'Niveau 2 !', pieces: 3, canvas: false });
    // La sortie arrêtée emporte la fête, sans attendre sa fin.
    const up = await page.evaluate(() => {
      const playing = !document.querySelector('#hud .hud-party').hidden;
      document.getElementById('ride-toggle').click();
      return playing;
    });
    if (!up) steps.fail('la fête est finie avant l’arrêt de la sortie');
    if (!(await until(hidden, 1500))) steps.fail('la fête survit à l’arrêt de la sortie');
    await capture('arretee');
    await page.evaluate(() => document.querySelector('dialog.recap[open]')?.close());
    await go('#accueil');
    await page.evaluate(() => document.querySelector('#garage-sport [data-sport="run"]')?.click());
    await go('#sortie');
    await until(() => page.evaluate(() => document.getElementById('hud').dataset.sport === 'run'), 10_000);
    await steps.mark('course à pied : pas de barre', { bar: '' });
  });

  await play('séance', {}, async ({ page, steps, ride, party, capture }) => {
    await ride('longue');
    await party();
    await steps.mark('niveau 2 passé en séance', { party: 'Niveau 2 !', inView: true, cut: false, over: '', bar: /^Niv\. 2 \| Niv\. 3/, barFits: true });
    // Un long message de séance et un carrefour : sous le bloc central, qui a grandi, et la carte sous le message.
    const under = await page.evaluate((text) => {
      const q = (s) => document.querySelector(s);
      const message = q('#hud [data-h="message"]');
      const junction = q('#hud [data-h="junction"]');
      const was = { hidden: message.hidden, text: message.textContent, junction: junction.hidden };
      const center = q('#hud .hud-center').getBoundingClientRect();
      message.hidden = false;
      message.textContent = text;
      const card = q('#hud .hud-party').getBoundingClientRect();
      const m = message.getBoundingClientRect();
      junction.hidden = false;
      // Ce qui reste, en pixels, entre chaque paire (négatif : l'un recouvre l'autre).
      const result = {
        'message sous le bloc central': Math.round(m.top - center.bottom),
        'carte sous le message': Math.round(card.top - m.bottom),
        'carrefour sous le bloc central': Math.round(junction.getBoundingClientRect().top - center.bottom),
      };
      message.hidden = was.hidden;
      message.textContent = was.text;
      junction.hidden = was.junction;
      return result;
    }, MESSAGE);
    for (const [name, px] of Object.entries(under)) if (px < -1) steps.fail(`séance : ${name}, recouvrement de ${-px} px`);
    await capture('seance');
  });

  return { trace: { errors: [], steps: traces }, failures };
};
