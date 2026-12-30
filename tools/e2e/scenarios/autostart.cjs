'use strict';
// Démarrage au premier coup de pédale : sur l'écran Sortie, tant que rien n'a été lancé à la main, la première puissance
// démarre la séance choisie (et la sortie qui la porte), ou la sortie libre ; un arrêt volontaire n'est pas défait par
// le pédalage qui continue (le trainer simulé pédale en continu). Une séance choisie pendant une sortie libre part au
// retour sur l'écran Sortie. Une séance prévue aujourd'hui est choisie d'office à l'ouverture et part de même ; arrêtée, ni
// le pédalage sur la Sortie ni l'accueil ne la relancent, mais un nouveau passage sur la Sortie, oui.
const { openPage, sleep, Steps } = require('../lib.cjs');

const RIDE_START = 'Démarrer la sortie';
const RIDE_STOP = 'Arrêter la sortie';

module.exports = async function autostart({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  await sleep(1500);

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const text = (id) => page.evaluate((id) => document.getElementById(id)?.textContent?.trim() ?? null, id);
  const go = (hash) => page.evaluate((h) => (location.hash = h), hash);
  /** Attend que le texte d'un élément corresponde (le démarrage automatique suit la première mesure). */
  async function waitText(id, want, ms = 8000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if ((await text(id)) === want) return;
      await sleep(100);
    }
  }

  /** Attend qu'un élément soit caché. */
  async function waitHidden(id, ms = 15_000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms && !(await page.evaluate((id) => document.getElementById(id)?.hidden === true, id))) await sleep(100);
  }

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const t = (id) => document.getElementById(id)?.textContent?.trim() ?? null;
      return {
        label,
        state: t('state'),
        ride: t('ride-toggle'),
        woStartHidden: document.getElementById('wo-start')?.hidden ?? null,
        woName: t('wo-name'),
      };
    }, label),
  );

  await click('connect-sim');
  await waitText('state', 'Connecté');
  await steps.mark('trainer simulé connecté', { state: 'Connecté', ride: RIDE_START });

  // 1. Sortie libre : on arrive sur l'écran Sortie, la première puissance la démarre.
  await go('#sortie');
  await waitText('ride-toggle', RIDE_STOP);
  await steps.mark('sortie démarrée au premier coup de pédale', { ride: RIDE_STOP, woStartHidden: false });

  // 2. Arrêt volontaire : le pédalage continue, rien ne repart.
  await click('ride-toggle');
  await sleep(1500);
  await steps.mark('arrêt volontaire non défait', { ride: RIDE_START });

  // 3. Séance choisie sur l'accueil, puis écran Sortie : la première puissance démarre la séance.
  await go('#accueil');
  await sleep(300);
  await page.evaluate(() => {
    document.querySelector('[data-wo="sample:sweet-spot"]').click();
  });
  await sleep(300);
  await steps.mark('séance choisie', { woName: /sweet spot/i, ride: RIDE_START });
  await go('#sortie');
  await waitText('ride-toggle', RIDE_STOP);
  await sleep(500);
  await steps.mark('séance démarrée au premier coup de pédale', { ride: RIDE_STOP, woStartHidden: true });

  // 4. Séance arrêtée : le pédalage qui continue ne la relance pas.
  await click('wo-stop');
  await sleep(1500);
  await steps.mark('séance arrêtée, pas relancée', { woStartHidden: false });

  // 5. La sortie roule encore, sans séance : l'aller-retour par l'accueil ne relance pas celle qu'on a arrêtée.
  await go('#accueil');
  await sleep(300);
  await go('#sortie');
  await sleep(1500);
  await steps.mark('retour sur la sortie libre, séance toujours arrêtée', { ride: RIDE_STOP, woStartHidden: false });

  // 6. Choisie à nouveau sur l'accueil pendant cette sortie libre : elle part au coup de pédale suivant sur la route.
  await go('#accueil');
  await sleep(300);
  await page.evaluate(() => {
    document.querySelector('[data-wo="sample:sweet-spot"]').click();
  });
  await sleep(300);
  await go('#sortie');
  // La sortie roule déjà : seul le bouton de la séance dit qu'elle est partie, plus ou moins vite selon la charge de la CI.
  await waitHidden('wo-start');
  await steps.mark('séance choisie en sortie libre puis démarrée', { ride: RIDE_STOP, woStartHidden: true });

  // 7. En pédalant, le bassin du cycliste se balance sur la selle ; en roue libre, il se remet d'aplomb.
  const swayIs = (rocking) =>
    page
      .waitForFunction((rocking) => {
        const v = Number(document.querySelector('canvas[data-sway]')?.dataset.sway);
        return rocking ? v >= 0.5 : v === 0;
      }, rocking, { timeout: 180_000 })
      .then(() => true, () => false);
  const rocking = await swayIs(true);
  await steps.mark('en pédalant, le bassin se balance', () => (rocking ? undefined : 'data-sway reste sous 0,5'));
  await page.evaluate(() => {
    window.__moulinetteStill = true;
  });
  const level = await swayIs(false);
  await steps.mark('en roue libre, le bassin est d’aplomb', () => (level ? undefined : 'data-sway ne revient pas à 0'));

  const raw = await page.evaluate(() => document.getElementById('log')?.textContent ?? '');
  const log = raw
    .split('\n')
    .filter(Boolean)
    .map((l) => l.replace(/^\d\d:\d\d:\d\d\s+/, ''));
  const count = (re) => log.filter((l) => re.test(l)).length;
  if (count(/^premier coup de pédale : démarrage de la sortie$/) !== 1) steps.fail(`journal : « démarrage de la sortie » ${count(/^premier coup de pédale : démarrage de la sortie$/)} fois, attendu 1`);
  if (count(/^premier coup de pédale : démarrage de la séance$/) !== 2) steps.fail(`journal : « démarrage de la séance » ${count(/^premier coup de pédale : démarrage de la séance$/)} fois, attendu 2`);
  if (count(/^séance démarrée : /) !== 2) steps.fail(`journal : « séance démarrée » ${count(/^séance démarrée : /)} fois, attendu 2`);
  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);

  const planned = await plannedToday({ browser, url });
  const waiting = await waitingAtStart({ browser, url });
  return { trace: { errors, steps: [...steps.list, ...planned.steps, ...waiting.steps], log }, failures: [...steps.failures, ...planned.failures, ...waiting.failures] };
};

/**
 * « Démarrer la séance » depuis le garage, puis personne ne pédale : sur la route, l'écran nomme la séance (jamais « Sortie
 * libre »), et la démarrer à la main la lance.
 */
async function waitingAtStart({ browser, url }) {
  // Sans trajet animé : le rendu logiciel de la CI y passe des minutes, et le trajet a son scénario (garage).
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }, url);
  await page.evaluate(() => {
    window.__moulinetteStill = true;
  });
  const click = (selector) => page.evaluate((s) => document.querySelector(s)?.click(), selector);
  const wait = (fn) => page.waitForFunction(fn, null, { timeout: 180_000 }).catch(() => {});
  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const t = (selector) => document.querySelector(selector)?.textContent?.trim() ?? null;
      return {
        label,
        prompt: document.getElementById('ride-start-prompt').hidden ? null : t('#ride-start-prompt'),
        kind: t('#hud [data-h="kind"]'),
        ride: t('#ride-toggle'),
        woStartHidden: document.getElementById('wo-start')?.hidden ?? null,
      };
    }, label),
  );

  await click('#connect-sim');
  await wait(() => document.getElementById('state')?.textContent?.trim() === 'Connecté');
  await click('[data-wo="sample:sweet-spot"]');
  await click('.wo-start');
  await wait(() => location.hash === '#sortie' && !document.getElementById('ride-start-prompt').hidden);
  // Le panneau se redessine après la phrase ; sur une machine lente, pas tout de suite.
  await wait(() => /^Séance : /.test(document.querySelector('#hud [data-h="kind"]')?.textContent ?? ''));
  await steps.mark('au départ, la séance est annoncée', { prompt: 'Pédale pour lancer ta séance', kind: /^Séance : /, ride: 'Démarrer la séance', woStartHidden: false });
  await click('#ride-toggle');
  await sleep(500);
  await steps.mark('démarrée à la main : la séance part', { prompt: null, ride: RIDE_STOP, woStartHidden: true });

  if (errors.length) steps.fail(`erreurs de la page (attente au départ) : ${errors.join(' | ')}`);
  await page.context().close();
  return { steps: steps.list, failures: steps.failures };
}

/** Une page neuve avec une séance prévue aujourd'hui dans la bibliothèque : personne ne la choisit. */
async function plannedToday({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  await page.evaluate(() => {
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const workout = { id: 'jour', name: 'Prévue du jour', blocks: [{ type: 'steady', durationS: 1800, power: 0.65 }], source: { provider: 'nolio', externalId: 'jour', scheduledAt: day }, updatedAt: Date.now() };
    localStorage.setItem('mamoulinette.workouts', JSON.stringify([workout]));
  });
  await page.reload({ waitUntil: 'load' });

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const t = (id) => document.getElementById(id)?.textContent?.trim() ?? null;
      return {
        label,
        trip: t('home-trip-workout'),
        state: t('state'),
        ride: t('ride-toggle'),
        woStartHidden: document.getElementById('wo-start')?.hidden ?? null,
        woName: t('wo-name'),
        sessionStarts: (t('log') ?? '').split('premier coup de pédale : démarrage de la séance').length - 1,
        // Ce qui a précédé une relance inattendue : « séance choisie » (un choix réarme) ou rien (un passage d'écran réarme).
        journal: (t('log') ?? '').split('\n').filter(Boolean).slice(-14),
      };
    }, label),
  );
  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const go = (hash) => page.evaluate((h) => (location.hash = h), hash);
  const until = async (fn, ms = 15_000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms && !(await page.evaluate(fn))) await sleep(200);
  };

  await until(() => /^Prévu/.test(document.getElementById('home-trip-workout')?.textContent ?? ''));
  await steps.mark('séance du jour prête à l’ouverture', { trip: /^Prévu aujourd’hui : Prévue du jour · 30 min/, woName: /Prévue du jour/ });

  await click('connect-sim');
  await until(() => document.getElementById('state')?.textContent?.trim() === 'Connecté');
  await go('#sortie');
  await until(() => document.getElementById('wo-start')?.hidden === true);
  await steps.mark('séance du jour démarrée au premier coup de pédale', { ride: RIDE_STOP, woStartHidden: true, sessionStarts: 1 });

  await click('wo-stop');
  await sleep(500);
  await click('ride-toggle');
  await sleep(1500);
  await steps.mark('arrêtée sur la Sortie : le pédalage ne relance rien', { ride: RIDE_START, sessionStarts: 1 });
  await go('#accueil');
  await sleep(1500);
  await steps.mark('à l’accueil, elle reste choisie et rien ne part', { trip: /^Prévu aujourd’hui/, ride: RIDE_START, sessionStarts: 1 });
  // Revenir sur la Sortie réarme le démarrage (app/auto-start.ts), pour elle comme pour une séance choisie à la main.
  await go('#sortie');
  await until(() => document.getElementById('wo-start')?.hidden === true);
  await steps.mark('revenir sur la Sortie la relance au premier coup de pédale', { ride: RIDE_STOP, sessionStarts: 2 });

  if (steps.failures.length) console.log(`  (autostart, journal de la page) ${steps.list.at(-1)?.journal?.join(' | ')}`);
  if (errors.length) steps.fail(`erreurs de la page (séance du jour) : ${errors.join(' | ')}`);
  await page.context().close();
  return { steps: steps.list, failures: steps.failures };
}
