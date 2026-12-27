'use strict';
// Le modèle de casque au vestiaire du garage : l'emplacement « Modèle de casque » propose l'aéro d'origine, le grimpeur
// ajouré et le caréné (à tous). Vérifie que les cases tiennent dans le panneau (cibles de 44 px, sans défilement), que les
// coques à part ne sont pas chargées au lancement, que chacune l'est quand on la porte, que seule la portée revient après
// un rechargement, que le choix est gardé après un rechargement, qu'on
// part avec (trainer simulé) et que la course à pied ne propose pas de modèle. Captures `.e2e/casque-<profil>-*.png`.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

module.exports = async function casque({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  page.setDefaultTimeout(60_000);
  const profile = activeProfile()?.name ?? 'desktop';
  const shot = (name) => screenshot(page, path.join(ROOT, '.e2e', `casque-${profile}-${name}.png`));
  const shells = new Set();
  page.on('request', (r) => {
    // Le serveur de dev sert aussi le chemin du fichier comme module (`?import`) : ce n'est pas le modèle.
    const shell = !r.url().includes('?import') && r.url().match(/\/helmet-(climb|fairing)(?:-[\w-]+)?\.glb/);
    if (shell) shells.add(shell[1]);
  });
  const home = () => page.waitForFunction(() => document.querySelector('[data-view="accueil"] .home')?.dataset.garage, null, { timeout: 60_000 });
  await home();
  await sleep(800);

  const waitFor = async (fn, ms = 60_000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await page.evaluate(fn)) return true;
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
        // Sur un téléphone couché, les icônes d'emplacement sont volontairement basses (36 px, `home.css`).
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
  const open = async () => {
    await page.locator('[data-spot="wardrobe"]').click();
    await waitFor(() => document.getElementById('garage-wardrobe').hasAttribute('data-open') && document.getElementById('garage-wardrobe').getAnimations().length === 0);
    await settled();
  };

  if ((await page.evaluate(() => document.querySelector('.home').dataset.garage)) !== 'ready') {
    console.log('  garage sans scène : le panneau du vestiaire n’existe pas, rien à vérifier');
    await page.context().close();
    return { trace: { errors, steps: [] }, failures: [] };
  }

  await open();
  await steps.mark('tenue : neuf emplacements', { open: true, fits: true, small: '', clipped: '', slots: 'jersey,shorts,helmet,helmetmodel,glasses,lens,shoe,sock,glove' });
  if (shells.size) steps.fail(`coque chargée avant qu’on la demande : ${[...shells].join(', ')}`);

  await slot('helmetmodel');
  await settled();
  await steps.mark('les trois casques', { pieces: 'origine,casque-grimpeur,casque-carene', photos: true, fits: true, small: '', clipped: '' });
  await piece('casque-grimpeur');
  await settled();
  await sleep(1500);
  await steps.mark('grimpeur porté', { outfit: 'helmetmodel:casque-grimpeur', photos: true, fits: true });
  await shot('grimpeur');
  if (!shells.has('climb')) steps.fail('la coque du casque grimpeur n’a pas été chargée');

  await piece('casque-carene');
  await settled();
  await sleep(1500);
  await steps.mark('caréné porté', { outfit: 'helmetmodel:casque-carene', photos: true, fits: true });
  await shot('carene');
  if (!shells.has('fairing')) steps.fail('la coque du casque caréné n’a pas été chargée');

  // Les cases des modèles ont photographié chaque coque ; au rechargement, seule celle qu'on porte doit revenir.
  shells.clear();
  await page.reload({ waitUntil: 'load' });
  await home();
  await sleep(2500);
  if (shells.has('climb')) steps.fail('la coque du casque grimpeur est rechargée sans être portée');
  await steps.mark('gardé après un rechargement', { outfit: 'helmetmodel:casque-carene', open: false });
  await shot('garage');

  // On part avec : trainer simulé, sortie libre.
  await page.evaluate(() => document.getElementById('connect-sim')?.click());
  await sleep(1500);
  await page.evaluate(() => (location.hash = '#sortie'));
  await sleep(8000);
  await shot('sortie');
  await page.evaluate(() => (location.hash = '#accueil'));
  await home();
  await sleep(2000);

  await open();
  await page.locator('#garage-wardrobe .gw-switch[aria-label="Sport"] button[data-key="run"]').click();
  await settled();
  await steps.mark('en course à pied, pas de modèle de casque', { slots: 'jersey,shorts,helmet,glasses,lens,shoe,sock', fits: true });
  await page.locator('#garage-wardrobe .gw-switch[aria-label="Sport"] button[data-key="bike"]').click();
  await settled();
  await slot('helmetmodel');
  await piece('origine');
  await settled();
  await sleep(1000);
  await steps.mark('retour à l’aéro', { outfit: '' });
  await shot('aero');

  await page.context().close();
  const failures = [...steps.failures];
  // Le rechargement et le départ interrompent des chargements en cours : WebKit les note sans code de réponse. Une
  // ressource introuvable, elle, dit son code et reste une erreur.
  const real = errors.filter((e) => e !== 'console.error: Failed to load resource');
  if (real.length) failures.push(`erreurs de la page : ${real.join(' | ')}`);
  return { trace: { errors, steps: steps.list }, failures };
};
