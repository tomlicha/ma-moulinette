'use strict';
// La barre de niveau du HUD et la fête d'un passage de niveau (docs/design/hud.md), carnet pré-rempli et trainer simulé qui
// compte (__moulinetteSimulatedCounts, serveur de dev seulement) : la barre avant le départ, le niveau 2 passé en route au
// premier record, la carte et ses trois pièces sans rien recouvrir, une seule fête ; sans animations, la carte seule ; en
// course à pied, pas de barre. La fête est essayée aussi devant un carrefour affiché.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

/** Trois sorties de quelques jours, 90 points en tout, aux petits meilleurs : la suivante bat le record sur 5 s (+25). */
function seed(now) {
  return [9, 6, 3].map((ago, i) => {
    const startMs = now - ago * 86_400_000;
    const day = new Date(startMs).toISOString().slice(0, 10);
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
    await page.addInitScript(() => (window.__moulinetteSimulatedCounts = true));
    await page.evaluate((rides) => {
      for (const ride of rides) localStorage.setItem(`mamoulinette.ride.${ride.id}`, JSON.stringify(ride));
      localStorage.setItem('mamoulinette.rides', JSON.stringify({ owner: null, rev: 0, ids: rides.map((r) => r.id), dirty: [] }));
    }, seed(Date.now()));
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
        return {
          label: step,
          bar: inBar ? [...bar.querySelectorAll('[data-lv="from"], [data-lv="to"], [data-lv="left"]')].map((e) => e.textContent).join(' | ') : '',
          // Entière dans le bloc central, et la piste a encore de quoi se voir.
          barFits: inBar ? inBar.left >= center.left - 1 && inBar.right <= center.right + 1 && bar.querySelector('.hl-track').getBoundingClientRect().width >= 40 : null,
          fill: inBar ? bar.querySelector('[data-lv="fill"]').style.width : '',
          party: r ? card.querySelector('[data-hp="title"]').textContent : '',
          note: r ? card.querySelector('[data-hp="note"]').textContent : '',
          pieces: r ? card.querySelectorAll('.hp-piece').length : 0,
          inView: r ? r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 : null,
          cut: r ? card.scrollHeight > card.clientHeight + 2 || card.scrollWidth > card.clientWidth + 2 : null,
          over: ['#hud .hud-center', '#hud .hud-left', '#hud .hud-bottom', '#hud .hud-challenge', '#hud .hud-message', '#ride-menu-open', '#near'].filter(touching).join(' '),
          canvas: !!q('#hud .hp-canvas'),
          // La fête en cours, même si l'écran de la sortie n'est pas montré.
          playing: card ? !card.hidden : false,
          // Le canevas des confettis laisse voir la route et le HUD.
          veil: q('#hud .hp-canvas') ? getComputedStyle(q('#hud .hp-canvas')).backgroundColor : '',
        };
      }, step),
    );
    const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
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
    /** Connecte le trainer simulé et roule : la sortie démarre au pédalage. */
    async function ride() {
      await click('connect-sim');
      await until(() => page.evaluate(() => document.getElementById('state')?.textContent?.trim() === 'Connecté'), 10_000);
      await page.evaluate(() => (location.hash = '#sortie'));
      if (!(await until(async () => (await toggle()) === 'Arrêter la sortie', 15_000))) steps.fail(`${label} : la sortie ne démarre pas`);
    }
    const party = () => page.waitForSelector('#hud .hud-party:not([hidden])', { state: 'attached', timeout: 180_000 });
    const gone = () => until(() => page.evaluate(() => document.querySelector('#hud .hud-party').hidden), 20_000);

    await body({ page, steps, click, until, ride, party, gone, capture });
    if (errors.length) steps.fail(`${label} : erreurs de la page : ${errors.join(' | ')}`);
    await page.context().close();
    failures.push(...steps.failures);
    traces.push(...steps.list);
  }

  await play('fête', {}, async ({ page, steps, ride, party, gone, capture }) => {
    await page.evaluate(() => (location.hash = '#sortie'));
    await page.waitForSelector('#hud .hud-level', { state: 'attached', timeout: 30_000 });
    await sleep(500);
    await steps.mark('avant le départ', { bar: 'Niv. 1 | Niv. 2 | 10 pts', barFits: true, party: '', canvas: false });
    await ride();
    await party();
    await sleep(900);
    await steps.mark('niveau 2 passé en route', { party: 'Niveau 2 !', note: 'À choisir à l’arrivée', pieces: 3, inView: true, cut: false, over: '', canvas: true, veil: 'rgba(0, 0, 0, 0)', bar: /^Niv\. 2 \| Niv\. 3/ });
    await capture('fete');
    // Un défi réussi au même moment : son bandeau et la carte ne se recouvrent pas.
    const banner = (hidden) => page.evaluate((hidden) => (document.querySelector('#hud .hud-challenge').hidden = hidden), hidden);
    const before = await page.evaluate(() => document.querySelector('#hud .hud-challenge').hidden);
    await banner(false);
    await steps.mark('bandeau de défi pendant la fête', { party: 'Niveau 2 !', over: '' });
    await capture('fete-defi');
    await banner(before);
    // Un carrefour affiché passe devant : la carte s'efface, puis revient.
    const junction = (hidden) => page.evaluate((hidden) => (document.querySelector('#hud [data-h="junction"]').hidden = hidden), hidden);
    await junction(false);
    await steps.mark('carrefour pendant la fête', { party: '' });
    await junction(true);
    if (!(await gone())) steps.fail('la fête ne s’efface pas');
    await steps.mark('après la fête', { party: '', canvas: false, bar: /^Niv\. 2 \| Niv\. 3/, barFits: true });
    await capture('apres');
    for (let i = 0; i < 30; i++) {
      await sleep(500);
      if (!(await page.evaluate(() => document.querySelector('#hud .hud-party').hidden))) {
        steps.fail('le même niveau est fêté deux fois');
        break;
      }
    }
  });

  await play('sans animations', { reducedMotion: 'reduce' }, async ({ page, steps, click, until, ride, party, gone, capture }) => {
    await ride();
    // Parti sur l'accueil avant le passage : la fête attend le retour à la sortie.
    await page.evaluate(() => (location.hash = '#accueil'));
    if (!(await until(() => page.evaluate(() => document.querySelector('#hud [data-lv="from"]')?.textContent === 'Niv. 2'), 120_000))) steps.fail('le niveau 2 ne passe pas');
    await sleep(2500);
    await steps.mark('hors de l’écran de la sortie : pas de fête', { playing: false });
    await page.evaluate(() => (location.hash = '#sortie'));
    await party();
    await steps.mark('animations réduites : la carte seule', { party: 'Niveau 2 !', pieces: 3, canvas: false });
    await capture('sans-animations');
    // La sortie arrêtée emporte la fête.
    await click('ride-toggle');
    if (!(await gone())) steps.fail('la fête survit à l’arrêt de la sortie');
    await page.evaluate(() => document.querySelector('dialog.recap[open]')?.close());
    await page.evaluate(() => (location.hash = '#accueil'));
    await page.evaluate(() => document.querySelector('#garage-sport [data-sport="run"]')?.click());
    await page.evaluate(() => (location.hash = '#sortie'));
    await until(() => page.evaluate(() => document.getElementById('hud').dataset.sport === 'run'), 10_000);
    await steps.mark('course à pied : pas de barre', { bar: '' });
  });

  return { trace: { errors: [], steps: traces }, failures };
};
