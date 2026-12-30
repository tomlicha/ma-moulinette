'use strict';
// La carte des parcours (docs/design/accueil-garage.md) : l'affiche du garage ouvre le monde illustré plein cadre. Tout y
// tient (pastilles sans recouvrement, cibles de 44 px, aucun défilement) ; regarder un parcours ne le choisit pas ; « Plan
// détaillé » ; « Choisir ce parcours » ; la croix, Échap et le focus rendu à l'affiche ; le clavier ; « moins
// d'animations » ; une encoche (simulée) ; l'appareil tourné ; un changement d'écran carte ouverte ; l'ancien menu, dont la
// carte détaillée ne se ferme pas toute seule. L'accueil montre les chiffres des parcours, leur profil et la miniature du
// plan sans lisser une seule route. L'appareil est celui du profil demandé (lib.cjs).
const path = require('node:path');
const { ROOT, openPage, sleep, Steps, screenshot, activeProfile } = require('../lib.cjs');

module.exports = async function carte({ browser, url }) {
  const summer = `${url}${url.includes('?') ? '&' : '?'}hiver=0`;
  let { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, summer);
  let runErrors;
  page.setDefaultTimeout(30_000);
  await watchSmoothing();
  await page.waitForFunction(() => document.querySelector('[data-view="accueil"] .home')?.dataset.garage, null, { timeout: 60_000 });
  await sleep(800);
  const smoothing = await checkSmoothing();
  const profile = activeProfile()?.name ?? 'defaut';

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const map = document.getElementById('world-map');
      const q = (s) => map.querySelector(s);
      const shown = (e) => !!e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
      const pins = [...map.querySelectorAll('.wm-pin')].filter(shown);
      const others = ['.wm-card', '.wm-title', '.wm-close'].map(q).filter(shown);
      const rect = (e) => e.getBoundingClientRect();
      const name = (e) => e.dataset.id ?? e.className;
      const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      const overlaps = [];
      for (const [i, a] of pins.entries())
        for (const b of [...pins.slice(i + 1), ...others]) if (hit(rect(a), rect(b))) overlaps.push(`${name(a)}/${name(b)}`);
      const outside = [...pins, ...others].filter((e) => {
        const r = rect(e);
        return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
      });
      const small = [...pins, q('.wm-go'), q('.wm-plan'), q('.wm-close')].filter(shown).filter((e) => Math.min(rect(e).width, rect(e).height) < 44);
      return {
        label,
        open: map.open,
        pins: pins.length,
        pressed: q('.wm-pin[aria-pressed="true"]')?.dataset.id ?? null,
        card: q('.wm-card h3')?.textContent ?? null,
        credit: q('.wm-credit')?.textContent ?? '',
        homeTitle: document.getElementById('home-title').textContent.trim(),
        detail: document.getElementById('map-dialog').open ? document.getElementById('map-desc').textContent : '',
        svgs: map.querySelectorAll('.wm-stage svg').length,
        focus: document.activeElement?.getAttribute('data-spot') ?? document.activeElement?.getAttribute('data-id') ?? '',
        overlaps: overlaps.join(' '),
        outside: outside.map(name).join(' '),
        small: small.map(name).join(' '),
        noScroll: document.documentElement.scrollWidth <= innerWidth + 1 && map.scrollWidth <= map.clientWidth + 1 && map.scrollHeight <= map.clientHeight + 1,
        turn: shown(q('.wm-turn')),
        modal: document.querySelectorAll('dialog:modal').length,
      };
    }, label),
  );

  const poster = () => page.locator('[data-spot="poster"]').click();
  const pin = (id) => page.locator(`#world-map .wm-pin[data-id="${id}"]`).click();
  const openMap = async () => {
    await poster();
    await page.waitForFunction(() => document.getElementById('world-map').open && document.querySelector('#world-map .wm-pin'));
    await sleep(400);
  };

  await openMap();
  const first = await steps.mark('carte ouverte', { open: true, pins: 7, pressed: 'col', card: 'Col des Érables', overlaps: '', outside: '', small: '', noScroll: true, turn: false });
  await screenshot(page, path.join(ROOT, '.e2e', `carte-${profile}.png`));

  await pin('alpe-dhuez');
  await sleep(300);
  await steps.mark('l’Alpe regardée', { card: 'Alpe d’Huez', pressed: 'alpe-dhuez', credit: /OpenStreetMap.*IGN/, homeTitle: first.homeTitle, overlaps: '', outside: '', small: '' });

  await page.locator('#world-map .wm-plan').click();
  await sleep(500);
  await steps.mark('plan détaillé', { open: true, detail: /Alpe d’Huez/ });
  await page.keyboard.press('Escape');
  await sleep(300);
  await steps.mark('plan refermé', { open: true, detail: '' });

  await page.locator('#world-map .wm-go').click();
  await sleep(400);
  await steps.mark('parcours choisi', { open: false, svgs: 0, homeTitle: 'Alpe d’Huez', modal: 0 });

  await openMap();
  await pin('montreal');
  await page.locator('#world-map .wm-close').click();
  await sleep(400);
  await steps.mark('fermée sans choisir', { open: false, homeTitle: 'Alpe d’Huez', focus: 'poster' });

  // Au clavier : Entrée sur une pastille la met en avant et le focus reste sur elle ; Échap ferme.
  await openMap();
  await page.locator('#world-map .wm-pin[data-id="rive"]').focus();
  await page.keyboard.press('Enter');
  await sleep(300);
  await steps.mark('pastille au clavier', { card: 'Rive du lac', focus: 'rive' });
  await page.keyboard.press('Escape');
  await sleep(400);
  await steps.mark('Échap', { open: false, homeTitle: 'Alpe d’Huez', focus: 'poster' });

  // « Moins d'animations » : rien ne bouge, et le personnage est posé sur le tracé, pas resté dans un coin.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openMap();
  const still = await page.evaluate(() => {
    const map = document.getElementById('world-map');
    const who = map.querySelector('.wm-who').getBoundingClientRect();
    return { animations: map.querySelectorAll('.wm-routes :is(animate, animateMotion)').length, inside: who.left > 20 && who.top > 20 };
  });
  if (still.animations || !still.inside) steps.failures.push(`moins d’animations : ${JSON.stringify(still)}`);
  await page.locator('#world-map .wm-close').click();
  await sleep(300);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Une encoche (les pilotes n'en ont pas : on la simule sur les tailles de téléphone) : le monde va jusqu'aux bords, ce
  // qu'on touche reste dedans.
  if (page.viewportSize().height < 520) {
    const notch = 47;
    await page.evaluate((px) => {
      const map = document.getElementById('world-map');
      map.style.setProperty('--wm-safe-left', `${px}px`);
      map.style.setProperty('--wm-safe-right', `${px}px`);
    }, notch);
    await openMap();
    await steps.mark('encoche', { overlaps: '', outside: '', small: '' });
    const bleed = await page.evaluate((px) => {
      const map = document.getElementById('world-map');
      const decor = map.querySelector('.wm-decor svg').getBoundingClientRect();
      const hidden = [...map.querySelectorAll('.wm-pin, .wm-card, .wm-title, .wm-close')].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.left < px - 1 || r.right > innerWidth - px + 1;
      });
      return { edgeToEdge: decor.left <= 0.5 && decor.right >= innerWidth - 0.5, underNotch: hidden.map((e) => e.dataset.id ?? e.className).join(' ') };
    }, notch);
    if (!bleed.edgeToEdge || bleed.underNotch) steps.failures.push(`encoche : ${JSON.stringify(bleed)}`);
    await screenshot(page, path.join(ROOT, '.e2e', `carte-${profile}-encoche.png`));
    await page.locator('#world-map .wm-close').click();
    await sleep(300);
    await page.evaluate(() => document.getElementById('world-map').removeAttribute('style'));
  }

  // Appareil tourné, carte ouverte (tactile) : on invite à tourner, la croix reste ; au retour, la carte est recadrée.
  if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) {
    const size = page.viewportSize();
    await openMap();
    // Sur Android, le toucher a mis la page en plein écran : le navigateur piloté refuse alors de redimensionner la fenêtre.
    await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
    await sleep(300);
    await page.setViewportSize({ width: size.height, height: size.width });
    await sleep(600);
    await steps.mark('en portrait', { open: true, turn: true, pins: 0, small: '', noScroll: true });
    await page.setViewportSize(size);
    await sleep(600);
    // La carte se redessine à l'image suivante, qui peut tarder sous WebKit : on attend qu'elle remplisse de nouveau la
    // fenêtre. Au bout du délai, l'étape dit ce qui dépasse.
    await page.waitForFunction(() => {
      const r = document.querySelector('#world-map .wm-stage').getBoundingClientRect();
      return Math.abs(r.width - innerWidth) < 2 || Math.abs(r.height - innerHeight) < 2;
    }, null, { timeout: 10_000 }).catch(() => {});
    await steps.mark('retour en paysage', { turn: false, pins: 7, overlaps: '', outside: '' });
    await page.locator('#world-map .wm-close').click();
    await sleep(300);
  }

  // « Retour » ou un lien, carte ouverte : elle se ferme, la page ne reste pas bloquée.
  await openMap();
  await page.evaluate(() => (location.hash = '#appareils'));
  await sleep(600);
  await steps.mark('écran changé', { open: false, svgs: 0, modal: 0 });

  // L'ancien menu : sa carte détaillée reste ouverte quand on revient à l'onglet.
  await page.evaluate(() => (location.hash = '#accueil'));
  await sleep(600);
  await page.evaluate(() => document.getElementById('home-style-chip').click()); // au garage : « Réglages », « Ancien menu » (garage.cjs)
  await sleep(600);
  await page.evaluate(() => document.getElementById('course-map').click());
  await sleep(400);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await sleep(200);
  await steps.mark('ancien menu, plan détaillé', { open: false, detail: /Alpe d’Huez/ });
  await page.keyboard.press('Escape');
  await onFoot();

  const failures = [...smoothing, ...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: steps.list, log: [] }, failures };

  /**
   * Note, dans la page rechargée, chaque lissage de route avec la pile de qui l'a demandé. Le lissage coûtait plus de la
   * moitié du lancement : l'accueil, qui n'a besoin que des altitudes et d'une miniature, ne doit en demander aucun.
   */
  async function watchSmoothing() {
    await page.route(/\/src\/domain\/course\/round-bends\.ts/, async (route) => {
      const response = await route.fetch();
      const note = 'Error.stackTraceLimit = 40; (globalThis.__lissages ||= []).push(String(new Error().stack));';
      const body = (await response.text()).replace(/function roundBends\([^)]*\)\s*\{/, (head) => head + note);
      await route.fulfill({ response, body });
    });
    await page.reload();
  }

  async function checkSmoothing() {
    const home = await page.evaluate(() => ({
      stacks: globalThis.__lissages ?? [],
      thumbs: [...document.querySelectorAll('.course-thumb .meta')].map((e) => e.textContent),
      spark: document.querySelector('#home-course-spark svg path')?.getAttribute('d') ?? '',
    }));
    const failures = [];
    // Les routes qui mènent à un ascenseur sont lissées au chargement : sans elles, c'est le relevé qui ne marche pas.
    if (!home.stacks.length) failures.push('lissage : aucun relevé, le module n’a pas été intercepté');
    const shown = home.stacks.filter((s) => /courseStats|network-map|poster-art/.test(s));
    if (shown.length) failures.push(`l’accueil lisse ${shown.length} route(s) pour s’afficher : ${shown[0]}`);
    if (!home.thumbs.length || !home.thumbs.every((t) => /\d/.test(t))) failures.push(`vignettes des parcours : ${JSON.stringify(home.thumbs)}`);
    if (!home.spark || /NaN/.test(home.spark)) failures.push(`profil de l’accueil : « ${home.spark.slice(0, 80)} »`);
    return failures;
  }

  /** À pied, sur une page neuve : le stade s'ajoute au cœur du vélodrome, et se choisit sur la carte. */
  async function onFoot() {
    await page.context().close();
    ({ page, errors: runErrors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, summer));
    page.setDefaultTimeout(30_000);
    await page.waitForFunction(() => document.querySelector('[data-view="accueil"] .home')?.dataset.garage, null, { timeout: 60_000 });
    await page.evaluate(() => (location.hash = '#appareils'));
    await sleep(500);
    await page.evaluate(() => document.querySelector('#garage-sport [data-sport="run"]').click());
    await page.evaluate(() => (location.hash = '#accueil'));
    await sleep(800);
    await openMap();
    await pin('stade');
    await sleep(300);
    await steps.mark('à pied, le stade', { pins: 8, pressed: 'stade', card: 'Stade', overlaps: '', outside: '', small: '' });
    await screenshot(page, path.join(ROOT, '.e2e', `carte-${profile}-stade.png`));
    await page.locator('#world-map .wm-go').click();
    await sleep(400);
    await steps.mark('stade choisi', { open: false, homeTitle: 'Stade', modal: 0 });
    errors.push(...runErrors);
  }
};
