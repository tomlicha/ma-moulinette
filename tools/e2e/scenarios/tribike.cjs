'use strict';
// Le vélo de triathlon au vestiaire du garage : on le choisit (tous l'ont), puis ses options gagnées aux niveaux (roue
// pleine, bidon entre les prolongateurs, bidon de selle), seedées ici comme des choix déjà faits. Vérifie que les cases
// tiennent dans le panneau (cibles de 44 px, sans défilement), que la tenue gardée suit les règles (une option enfourche le
// vélo de triathlon, le quitter la range), que le modèle de triathlon n'est pas chargé au lancement, et qu'on peut
// partir avec (trainer simulé). Captures `.e2e/tribike-<profil>-*.png`.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

module.exports = async function tribike({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  page.setDefaultTimeout(60_000);
  const profile = activeProfile()?.name ?? 'desktop';
  const shot = (name) => screenshot(page, path.join(ROOT, '.e2e', `tribike-${profile}-${name}.png`));
  const models = [];
  page.on('request', (r) => {
    // Le serveur de dev sert aussi le chemin du fichier comme module (`?import`) : ce n'est pas le modèle.
    if (r.url().includes('?import')) return;
    const m = /\/(bike(?:-tri)?)(?:-[\w-]+)?\.glb/.exec(r.url());
    if (m) models.push(m[1]);
  });
  // Les options gagnées : des choix de niveau déjà faits.
  await page.evaluate(() => {
    localStorage.setItem('mamoulinette.wardrobe', JSON.stringify({ choices: { 5: 'roue-pleine', 10: 'bidon-avant', 15: 'bidon-selle' }, outfit: {} }));
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('[data-view="accueil"] .home')?.dataset.garage, null, { timeout: 60_000 });
  await sleep(800);

  const waitFor = async (fn, arg, ms = 60_000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await page.evaluate(fn, arg)) return true;
      await sleep(150);
    }
    return false;
  };

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const vis = (el) => !!el && el.checkVisibility() && el.getBoundingClientRect().width > 0;
      const panel = document.getElementById('garage-wardrobe');
      const body = document.getElementById('garage-wardrobe-body');
      const targets = [...body.querySelectorAll('button.gw-slot, button.gw-piece')].filter(vis);
      const outfit = JSON.parse(localStorage.getItem('mamoulinette.wardrobe') ?? '{"outfit":{}}').outfit;
      return {
        label,
        garage: document.querySelector('.home').dataset.garage,
        open: panel.hasAttribute('data-open'),
        fits: body.scrollHeight <= body.clientHeight + 1 && document.scrollingElement.scrollWidth <= innerWidth + 1,
        // Sur un téléphone couché, les icônes d'emplacement sont volontairement basses (36 px, `home.css`) : huit par partie.
        small: targets.filter((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height) < (e.classList.contains('gw-slot') && innerHeight < 500 ? 35.5 : 43.5)).map((e) => e.dataset.slot ?? e.dataset.piece).join(','),
        clipped: targets.filter((e) => e.getBoundingClientRect().bottom > innerHeight + 1).map((e) => e.dataset.slot ?? e.dataset.piece).join(','),
        slots: [...body.querySelectorAll('.gw-slot')].filter(vis).map((e) => e.dataset.slot).join(','),
        pieces: [...body.querySelectorAll('.gw-piece')].filter(vis).map((e) => e.dataset.piece).join(','),
        photos: [...body.querySelectorAll('.gw-art')].every((a) => !a.classList.contains('gw-wait') && !!a.querySelector('img, svg')),
        outfit: Object.entries(outfit).sort().map(([k, v]) => `${k}:${v}`).join(','),
      };
    }, label),
  );

  const slot = (id) => page.locator(`#garage-wardrobe .gw-slot[data-slot="${id}"]`).click();
  const piece = (id) => page.locator(`#garage-wardrobe .gw-piece[data-piece="${id}"]`).click();
  const settled = async () => {
    await waitFor(() => [...document.querySelectorAll('#garage-wardrobe .gw-art')].every((a) => !a.classList.contains('gw-wait')));
    await sleep(600);
  };

  if ((await page.evaluate(() => document.querySelector('.home').dataset.garage)) !== 'ready') {
    console.log('  garage sans scène : le panneau du vestiaire n’existe pas, rien à vérifier');
    await page.context().close();
    return { trace: { errors, steps: [] }, failures: [] };
  }
  // Au lancement, personne ne le porte : il n'est pas chargé (les vignettes du vestiaire, elles, le photographient).
  if (models.includes('bike-tri')) steps.fail('le vélo de triathlon est chargé au lancement, avant d’ouvrir le vestiaire');
  await page.locator('[data-spot="wardrobe"]').click();
  await waitFor(() => document.getElementById('garage-wardrobe').hasAttribute('data-open') && document.getElementById('garage-wardrobe').getAnimations().length === 0);
  await page.locator('#garage-wardrobe .gw-switch[aria-label="Partie"] button[data-key="bike"]').click();
  await settled();
  await steps.mark('vélo : huit emplacements', { open: true, fits: true, small: '', clipped: '', slots: 'bike,frame,tape,saddle,tyre,wheel,frontbottle,rearbottle' });

  await slot('bike');
  await settled();
  await steps.mark('les deux vélos', { pieces: 'origine,velo-triathlon', photos: true, fits: true });
  await shot('modele');
  await piece('velo-triathlon');
  await settled();
  await steps.mark('triathlon porté', { outfit: 'bike:velo-triathlon', fits: true });
  await sleep(1500);
  await shot('triathlon');
  if (!models.includes('bike-tri')) steps.fail('le modèle du vélo de triathlon n’a pas été chargé');

  for (const [s, id, name] of [['wheel', 'roue-pleine', 'roue'], ['frontbottle', 'bidon-avant', 'bidon-avant'], ['rearbottle', 'bidon-selle', 'bidon-selle']]) {
    await slot(s);
    await settled();
    await steps.mark(`${name} : proposé`, { pieces: `origine,${id}`, photos: true, fits: true, small: '', clipped: '' });
    await piece(id);
    await settled();
    await sleep(800);
    await steps.mark(`${name} : porté`, { outfit: (o) => o.includes(`${s}:${id}`), fits: true });
    await shot(name);
  }

  await slot('bike');
  await piece('origine');
  await settled();
  await steps.mark('retour au vélo de route : les options rangées', { outfit: '' });
  await slot('wheel');
  await piece('roue-pleine');
  await settled();
  await steps.mark('la roue pleine enfourche le vélo de triathlon', { outfit: 'bike:velo-triathlon,wheel:roue-pleine' });

  await page.keyboard.press('Escape');
  await sleep(1500);
  await steps.mark('vestiaire fermé', { open: false });
  await shot('garage');

  // On part avec : trainer simulé, sortie libre, la route dessine le vélo de triathlon.
  await page.evaluate(() => document.getElementById('connect-sim')?.click());
  await sleep(1500);
  await page.evaluate(() => (location.hash = '#sortie'));
  await sleep(8000);
  await shot('sortie');

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list }, failures };
};
