'use strict';
// La piste d'athlétisme du vélodrome (parcours « Stade », docs/design/course-a-pied.md), avec le tapis simulé : à vélo,
// l'accueil ne la propose pas ; garage en course, on la choisit (« 400 m le tour »), « Courir » mène sur la piste, où le
// coureur reste sur la ligne de course, sans carrefour ni « sortir de la piste » ; le choix est gardé au rechargement ;
// retour au vélo, l'accueil revient à un parcours de vélo. Captures dans `.e2e/stade-<profil>-*.png`.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

// La course n'avance que d'une seconde au plus par pas servi : sans carte graphique, elle peut demander plus d'une minute.
const BELT_WAIT_MS = 150_000;

module.exports = async function stade({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const profile = activeProfile()?.name ?? 'desktop';
  const shot = (name) => screenshot(page, path.join(ROOT, '.e2e', `stade-${profile}-${name}.png`));
  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const go = (hash) => page.evaluate((h) => (location.hash = h), hash);
  const pickSport = (sport) => page.evaluate((s) => document.querySelector(`#garage-sport [data-sport="${s}"]`)?.click(), sport);
  const pickStade = () => page.evaluate(() => document.querySelector('#course-thumbs [data-course="stade"]')?.click());
  const waitFor = async (fn, ms = 10_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await fn()) return true;
      await sleep(150);
    }
    return false;
  };

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const el = (id) => document.getElementById(id);
      const thumb = document.querySelector('#course-thumbs [data-course="stade"]');
      return {
        label,
        hash: location.hash,
        offered: !!thumb && !thumb.hidden,
        chosen: thumb?.getAttribute('aria-checked') === 'true',
        meta: thumb?.querySelector('.meta')?.textContent ?? null,
        title: el('home-title')?.textContent ?? null,
        rank: el('home-course-rank')?.textContent ?? null,
        rideToggle: el('ride-toggle')?.textContent?.trim() ?? null,
        lane: document.querySelector('canvas[data-lane]')?.dataset.lane ?? null,
        trackExit: !!document.querySelector('.rn-exit')?.getClientRects().length,
      };
    }, label),
  );

  await sleep(1500);
  await steps.mark('à vélo, pas de stade', { offered: false, chosen: false, rank: /\/ 7$/ });

  await go('#appareils');
  await sleep(500);
  await pickSport('run');
  await click('connect-treadmill-sim');
  await waitFor(() => page.evaluate(() => document.getElementById('state-treadmill')?.textContent?.trim() === 'Connecté'));
  await go('#accueil');
  await sleep(500);
  await pickStade();
  await sleep(500);
  await steps.mark('en course, le stade est choisi', { offered: true, chosen: true, meta: '400 m le tour', title: 'Stade', rank: 'Parcours 8 / 8' });
  await shot('accueil');

  await page.evaluate(() => {
    const belt = document.getElementById('belt');
    belt.value = '12';
    belt.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click('home-ride');
  if (!(await waitFor(() => page.evaluate(() => document.getElementById('ride-toggle')?.textContent?.trim() === 'Arrêter la course'), BELT_WAIT_MS))) {
    steps.fail('la course n’a pas démarré sur le stade');
  }
  await sleep(5000);
  await steps.mark('sur la piste', { hash: '#sortie', rideToggle: 'Arrêter la course', lane: /^-?0\.0$/, trackExit: false });
  await shot('course');

  // Le choix est gardé : au rechargement, le garage encore en course, l'accueil revient au stade.
  await page.reload({ waitUntil: 'load', timeout: 30_000 });
  await go('#accueil');
  await sleep(2000);
  await steps.mark('rechargé : toujours le stade', { offered: true, chosen: true, title: 'Stade' });

  await go('#appareils');
  await sleep(500);
  await pickSport('bike');
  await go('#accueil');
  await sleep(500);
  await steps.mark('retour au vélo : un parcours de vélo', { offered: false, chosen: false, title: (t) => t !== 'Stade', rank: /\/ 7$/ });

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list }, failures };
};
