'use strict';
// Le son du garage et de la sortie (docs/superpowers/specs/2026-12-24-environnement-sonore-design.md), avec le trainer simulé : ce qui
// sonne se lit par `__moulinetteSound` (en développement seulement). Le son lui-même ne s'écoute pas ici : tools/audio/preview.cjs
// le rend en WAV. L'appareil est celui du profil demandé (lib.cjs).
const path = require('node:path');
const { ROOT, openPage, sleep, Steps, screenshot, activeProfile, waitForRender } = require('../lib.cjs');

module.exports = async function son({ browser, url }) {
  const { page, errors } = await openPage(browser, {}, url);
  // La porte du garage sur le vrai monde est éteinte sans carte graphique (`liveDoor`) : ce scénario écoute ce qui entre par
  // elle, il l'allume. Ce que le garage joue est noté dans la page : un bruit ne dure qu'une image.
  await page.addInitScript(() => {
    window.__moulinetteDoorOnSoftware = true;
    window.__garageHeard = { hits: [], city: 0 };
    // À chaque image : sur un runner chargé, deux images se suivent sans laisser passer un minuteur, et le bruit serait manqué.
    const note = () => {
      requestAnimationFrame(note);
      const g = globalThis.__moulinetteSound?.().garage;
      if (!g) return;
      for (const h of g.garage.hits) if (!window.__garageHeard.hits.includes(h.sound)) window.__garageHeard.hits.push(h.sound);
      window.__garageHeard.city = Math.max(window.__garageHeard.city, g.places.city.level);
    };
    requestAnimationFrame(note);
  });
  await page.reload({ waitUntil: 'load' });
  await sleep(1500);
  const chromium = browser.browserType().name() === 'chromium';
  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const go = (hash) => page.evaluate((h) => (location.hash = h), hash);
  const set = (id, value) => page.evaluate(([id, value]) => {
    const el = document.getElementById(id);
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, [id, value]);
  const read = () => page.evaluate(() => {
    const s = globalThis.__moulinetteSound?.();
    if (!s) return { loaded: false };
    return {
      loaded: true,
      state: s.state,
      sounding: !!s.frame,
      pedal: (s.frame?.ride.pedal ?? 0) > 0,
      recorded: s.pedal,
      tyre: (s.frame?.ride.tyre ?? 0) > 0 && s.tyre,
      stroke: Math.round((s.frame?.ride.strokeHz ?? 0) * 10) / 10,
      voices: s.frame ? s.frame.passers.filter(Boolean).length : 0,
      city: s.frame?.places.city.level ?? 0,
      birds: s.frame?.places.birds.level ?? 0,
      ready: s.places,
      garage: !!s.garage,
      heard: window.__garageHeard,
    };
  });
  const menu = () => page.evaluate(() => ({
    on: document.getElementById('sound-toggle').checked,
    volume: document.getElementById('sound-out').textContent,
    locked: document.getElementById('sound-volume').disabled,
    garageOn: document.getElementById('home-sound').getAttribute('aria-checked') === 'true',
  }));
  /** Attend `ok` sur ce qui sonne ; rend le relevé qui a mis fin à l'attente. */
  const until = async (ok, ms = 20_000) => {
    const t = Date.now();
    for (;;) {
      const s = await read();
      if (ok(s) || Date.now() - t > ms) return s;
      await sleep(150);
    }
  };
  let seen = {};
  const steps = new Steps(async (label) => ({ label, ...seen, ...(await menu()) }));

  await until((s) => s.loaded);
  // Un vrai geste : les clics par script n'en sont pas un pour le navigateur, et le son attend le premier.
  await page.keyboard.press('Shift');
  // Montréal : on part en pleine ville, été comme hiver (les vignettes, ou les flèches ‹ › sur téléphone couché).
  await page.evaluate(() => {
    const thumb = document.querySelector('.course-thumb[data-course="montreal"]');
    if (thumb?.getClientRects().length) return thumb.click();
    for (let i = document.querySelectorAll('.course-thumb').length; i > 0 && thumb?.getAttribute('aria-checked') !== 'true'; i--) document.getElementById('home-course-next')?.click();
  });
  // La vue 3D dit où l'on est et place les coureurs. Construite avant de partir : le parcours quitte la ville au bout de 700 m,
  // et sur un runner lent (WebKit) on y arrivait en forêt.
  const built = await waitForRender(page, 420_000);
  // La porte se lève sur Montréal : elle s'arrête en haut, et la ville entre. Sans carte graphique, elle s'ouvre d'un coup.
  const doorHeard = (s) => s.heard.city > 0.2 && s.heard.hits.includes('thud');
  seen = await until(doorHeard, 180_000);
  await steps.mark('au garage : la porte, puis la ville', (s) => (doorHeard(s) ? undefined : JSON.stringify(s)));
  const chip = page.locator('#home-sound');
  const chipBox = await chip.boundingBox({ timeout: 60_000 });
  await chip.click({ timeout: 60_000 });
  seen = await until((s) => !s.garage);
  await steps.mark('coupé au garage : silence', { garage: false, on: false, garageOn: false });
  await chip.click({ timeout: 60_000 });
  seen = await read();
  await steps.mark('rallumé au garage', { on: true, garageOn: true });

  await click('connect-sim');
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && (await page.evaluate(() => document.getElementById('state')?.textContent?.trim())) !== 'Connecté') await sleep(100);
  seen = await read();
  await steps.mark('avant de rouler : silence, réglages de départ', { sounding: false, on: true, volume: '60 %', locked: false });

  await click('ride-toggle');
  await go('#sortie');
  // Comme les lieux : le WebKit de la CI ne sait pas forcément décoder un MP3.
  // Le trainer simulé tourne les jambes à 83-87 tr/min : deux poussées par tour, soit 2,8 à 2,9 par seconde.
  const pedalling = (s) => s.pedal && s.stroke >= 2.7 && s.stroke <= 2.9 && (!chromium || (s.recorded && s.state === 'running'));
  seen = await until(pedalling, 60_000);
  await steps.mark('en roulant : on s’entend pédaler, au rythme de la cadence', (s) => (pedalling(s) ? undefined : JSON.stringify(s)));

  // Le pneu est calculé : sa boucle existe dès le premier tour de roue, sur tous les moteurs.
  const rolling = (s) => s.tyre;
  seen = await until(rolling, 30_000);
  await steps.mark('en roulant : on entend son pneu', (s) => (rolling(s) ? undefined : JSON.stringify(s)));

  // L'enregistrement se télécharge en arrivant en ville ; le WebKit de la CI ne sait pas forcément décoder un MP3.
  const inCity = (s) => s.city > 0.5 && (!chromium || s.ready?.includes('city'));
  seen = await until(inCity, 120_000);
  await steps.mark('en ville : sa rumeur, sans oiseaux', (s) => (inCity(s) && s.birds < 0.5 && (!chromium || s.ready.length === 1) ? undefined : JSON.stringify(s)));

  await set('virtual', '8');
  seen = await until((s) => s.voices > 0, 60_000);
  await steps.mark('un peloton : trois voix, pas une de plus', { voices: 3 });
  await set('virtual', '0');
  seen = await until((s) => s.voices === 0);
  await steps.mark('le peloton parti, ses voix aussi', { voices: 0, pedal: true });

  await click('ride-menu-open');
  await page.evaluate(() => document.getElementById('sound-toggle').scrollIntoView({ block: 'center' }));
  const box = await page.evaluate(() => ['sound-toggle', 'sound-volume'].map((id) => {
    const r = document.getElementById(id).closest('label').getBoundingClientRect();
    return { h: Math.round(r.height), inside: r.left >= 0 && r.right <= innerWidth };
  }));
  await screenshot(page, path.join(ROOT, '.e2e', `son-${activeProfile()?.name ?? 'defaut'}.png`));
  await set('sound-volume', '30');
  await click('sound-toggle');
  seen = await until((s) => !s.sounding);
  await steps.mark('coupé dans le menu', { sounding: false, on: false, garageOn: false, volume: '30 %', locked: true });
  await click('sound-toggle');
  seen = await until((s) => s.pedal);
  await steps.mark('rallumé', { sounding: true, on: true, locked: false });
  await click('ride-menu-close');

  await go('#accueil');
  seen = await until((s) => !s.sounding);
  await steps.mark('écran quitté, sortie toujours en cours : silence', { sounding: false });
  await go('#sortie');
  seen = await until((s) => s.sounding);
  await steps.mark('de retour sur la sortie', { sounding: true });
  await click('ride-toggle');
  seen = await until((s) => !s.sounding);
  await steps.mark('sortie arrêtée : silence', { sounding: false });

  await page.reload();
  await sleep(1500);
  await until((s) => s.loaded);
  seen = await read();
  await steps.mark('réglages gardés', { on: true, volume: '30 %', sounding: false });

  const failures = [...steps.failures];
  if (!built) failures.push('la vue 3D ne s’est pas construite');
  if (box.some((b) => b.h < 44 || !b.inside)) failures.push(`réglages du son : ${JSON.stringify(box)}`);
  if (!chipBox || chipBox.width < 44 || chipBox.height < 44 || chipBox.x < 0) failures.push(`bouton du son au garage : ${JSON.stringify(chipBox)}`);
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, box, chipBox, steps: steps.list }, failures };
};
