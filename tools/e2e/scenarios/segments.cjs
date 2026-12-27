'use strict';
// Les segments chronométrés (docs/design/segments.md) au vélodrome, trainer simulé : l'annonce 250 m avant la ligne, « C'est
// parti ! », le chrono, puis le temps du premier tour sous le chrono du suivant ; le bandeau dans l'écran
// — sur le côté droit, jamais au milieu —, rien sous 12 px ; les repères sur la carte (ordinateur, tablette) ; aucune erreur
// de page. Au carrefour (simulé : le vélodrome n'en a pas), le chrono reste à l'écran. Suit l'horloge réelle (deux tours).
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, waitForRender, Steps } = require('../lib.cjs');

const RIDE_STOP = 'Arrêter la sortie';
const START_MS = 90_000;
// Sans GPU, sous WebKit, la construction de la vue 3D a pris jusqu'à 351 s en CI (levelup.cjs).
const BUILD_MS = 600_000;
/** L'annonce vient après 250 m, un tour fait 503 m : large marge sur un runner lent. */
const LAP_MS = 240_000;

module.exports = async function segments({ browser, url }) {
  const profile = activeProfile()?.name ?? 'desktop';
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());
  await page.evaluate(() => localStorage.setItem('mamoulinette.course', 'velodrome'));
  await page.reload();
  // Chaque état du bandeau est noté au passage : « C'est parti ! » ne dure que 2 s.
  await page.evaluate(() => {
    window.__segments = [];
    new MutationObserver(() => {
      const panel = document.querySelector('#near .ride-segment');
      if (!panel || panel.hidden) return;
      const line = `${panel.dataset.tone} : ${[...panel.querySelectorAll('strong, p')].map((e) => e.textContent).join(' | ')}`;
      if (window.__segments.at(-1) !== line) window.__segments.push(line);
    }).observe(document.getElementById('near'), { subtree: true, childList: true, attributes: true });
  });

  const steps = new Steps((step) =>
    page.evaluate((step) => {
      const q = (s) => document.querySelector(s);
      const panel = q('#near .ride-segment');
      const shown = !!panel && !panel.hidden && panel.getClientRects().length > 0;
      const r = shown ? panel.getBoundingClientRect() : undefined;
      const center = q('#hud .hud-center').getBoundingClientRect();
      // La taille réelle des textes : celle de la feuille, à l'échelle de l'encart.
      const scale = r ? r.width / panel.offsetWidth : 0;
      const sizes = r ? [...panel.querySelectorAll('strong, p')].filter((e) => e.getClientRects().length).map((e) => parseFloat(getComputedStyle(e).fontSize) * scale) : [];
      return {
        label: step,
        seen: window.__segments.join(' / '),
        inView: r ? r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 : null,
        // Sur le côté droit, sans toucher au bloc central.
        aside: r ? r.left > innerWidth / 2 && r.left >= center.right - 1 : null,
        smallest: sizes.length ? Math.round(Math.min(...sizes) * 10) / 10 : null,
        // Sur téléphone, le segment prend la place de la carte : pas de repères à y chercher.
        mapMarks: matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches ? null : document.querySelectorAll('#near [data-mark]').length,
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
  const seen = (pattern) => page.evaluate((source) => window.__segments.some((line) => new RegExp(source).test(line)), pattern.source);
  const capture = (name) => screenshot(page, path.join(ROOT, '.e2e', `segments-${name}-${profile}.png`));

  if (!(await waitForRender(page, BUILD_MS))) steps.fail(`la vue 3D n’est pas prête après ${BUILD_MS / 1000} s`);
  await click('#connect-sim');
  await until(() => page.evaluate(() => document.getElementById('state')?.textContent?.trim() === 'Connecté'), 10_000);
  await page.evaluate(() => (location.hash = '#sortie'));
  if (!(await until(async () => (await toggle()) === RIDE_STOP, START_MS))) steps.fail('la sortie ne démarre pas');

  if (!(await until(() => seen(/^approach : Tour du vélodrome · 503 m \| Départ dans \d+ m$/), LAP_MS))) steps.fail('le tour ne s’annonce pas');
  // La carte se redessine à son rythme (HudPresenter, toutes les 125 ms), après le bandeau : ses repères sont attendus.
  await until(() => page.evaluate(() => matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches || !!document.querySelector('#near [data-mark]')), 10_000);
  await steps.mark('annonce avant la ligne', { inView: true, aside: true, smallest: (px) => px >= 12, mapMarks: (n) => n === null || n >= 1 });
  await capture('annonce');

  if (!(await until(() => seen(/^go : C’est parti !/), LAP_MS))) steps.fail('pas de « C’est parti ! » à la ligne');
  if (!(await until(() => seen(/^running : Tour du vélodrome \| [\d:,]+( s)? \| Arrivée dans \d+ m/), 30_000))) steps.fail('pas de chrono');
  await steps.mark('en plein tour', { inView: true, aside: true, smallest: (px) => px >= 12 });
  await capture('chrono');

  // Plusieurs segments finissent juste avant un carrefour : son panneau et son nom ne doivent jamais cacher le temps. Forcé
  // et mesuré d'un seul tenant, avant que la sortie ne les remette.
  const junction = await page.evaluate(() => {
    const name = document.querySelector('#near .rn-junction');
    const panel = document.querySelector('#hud [data-h="junction"]');
    const was = [name.hidden, panel.hidden, name.textContent];
    name.hidden = panel.hidden = false;
    name.textContent = 'Le Moulin · 210 m';
    const out = {
      time: document.querySelector('#near .ride-segment p').getClientRects().length > 0,
      cardAboveBottom: document.getElementById('near').getBoundingClientRect().bottom <= document.querySelector('#hud .hud-bottom').getBoundingClientRect().top,
    };
    [name.hidden, panel.hidden, name.textContent] = was;
    return out;
  });
  if (!junction.time) steps.fail('au carrefour, le chrono du segment disparaît');
  if (!junction.cardAboveBottom) steps.fail('au carrefour, l’encart descend sur le bandeau du bas');

  if (!(await until(() => seen(/\| Tour du vélodrome : [\d:,]+( s)?$/), LAP_MS))) steps.fail('pas de temps au tour suivant');
  await capture('temps');

  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors: [], steps: steps.list }, failures: steps.failures };
};
