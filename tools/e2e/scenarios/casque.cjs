'use strict';
// Le casque au vestiaire du garage : une seule entrée « Casque », avec les volets Couleur et Modèle (l'aéro d'origine, le
// grimpeur ajouré, la case « Casque chrono » qui réunit les trois chronos, le casque à boudins et la coque 80-90, à tous ; la couleur de celui-ci est son cuir, noir ou marron), et « Lunettes » avec les volets Modèle et Verres. Vérifie que les cases tiennent
// dans le panneau (cibles de 44 px, sans défilement), que les coques à part ne sont pas chargées au lancement, qu'elles le
// sont quand on les porte, que les chronos enfourchent le vélo de triathlon, que le choix est gardé après un rechargement,
// qu'on part avec (trainer simulé) et que la course à pied n'a ni modèle ni sous-menu au casque.
// Captures `.e2e/casque-<profil>-*.png`.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

module.exports = async function casque({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  page.setDefaultTimeout(60_000);
  const profile = activeProfile()?.name ?? 'desktop';
  const shot = (name) => screenshot(page, path.join(ROOT, '.e2e', `casque-${profile}-${name}.png`));
  const shells = { climb: 0, chrono: 0, screen: 0, leather: 0, retro: 0, tt89: 0 };
  page.on('request', (r) => {
    // Le serveur de dev sert aussi le chemin du fichier comme module (`?import`) : ce n'est pas le modèle.
    const model = !r.url().includes('?import') && /\/helmet-(climb|chrono|screen|leather|retro|tt89)(?:-[\w-]+)?\.glb/.exec(r.url())?.[1];
    if (model) shells[model]++;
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
        // Un nom de pièce se lit en entier, sur une ou deux lignes.
        cut: [...body.querySelectorAll('.gw-piece .gw-name')].filter((e) => vis(e) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 3)).map((e) => e.textContent).join(','),
        slots: [...body.querySelectorAll('.gw-slot')].filter(vis).map((e) => e.dataset.slot).join(','),
        parts: [...body.querySelectorAll('.gw-slot-head .gw-switch button')].filter(vis).map((e) => e.dataset.key).join(','),
        pieces: [...body.querySelectorAll('.gw-piece')].filter(vis).map((e) => e.dataset.piece).join(','),
        photos: [...body.querySelectorAll('.gw-art')].every((a) => !a.classList.contains('gw-wait') && !!a.querySelector('img, svg')),
        worn: [...body.querySelectorAll('.gw-piece[aria-pressed="true"]')].filter(vis).map((e) => e.dataset.piece).join(','),
        outfit: Object.entries(outfit).sort().map(([k, v]) => `${k}:${v}`).join(','),
      };
    }, label),
  );

  const slot = (id) => page.locator(`#garage-wardrobe .gw-slot[data-slot="${id}"]`).click();
  const part = (slot) => page.locator(`#garage-wardrobe .gw-slot-head .gw-switch button[data-key="${slot}"]`).click();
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
  await steps.mark('tenue : sept emplacements', { open: true, fits: true, small: '', clipped: '', slots: 'jersey,shorts,helmet,glasses,shoe,sock,glove', parts: '' });
  if (Object.values(shells).some(Boolean)) steps.fail('une coque de casque est chargée avant qu’on la demande');

  await slot('glasses');
  await settled();
  await steps.mark('lunettes et verres réunis', { parts: 'glasses,lens', fits: true, small: '', clipped: '' });
  await part('lens');
  await settled();
  await steps.mark('les verres', { parts: 'glasses,lens', fits: true, small: '', clipped: '' });
  await shot('verres');

  await slot('helmet');
  await settled();
  await part('helmetmodel');
  await settled();
  await steps.mark('les casques', { parts: 'helmet,helmetmodel', pieces: 'origine,casque-grimpeur,groupe-chrono,casque-boudins,casque-80', photos: true, fits: true, cut: '', small: '', clipped: '' });
  await piece('casque-grimpeur');
  await settled();
  await sleep(1500);
  await steps.mark('grimpeur porté', { outfit: 'helmetmodel:casque-grimpeur', photos: true, fits: true });
  await shot('grimpeur');
  if (!shells.climb) steps.fail('la coque du casque grimpeur n’a pas été chargée');
  // Les chronos tiennent en une case : l'ouvrir ne change pas la tenue.
  await piece('groupe-chrono');
  await settled();
  await steps.mark('les casques de chrono', { pieces: 'groupe-retour,casque-chrono,casque-ecran,casque-1989', outfit: 'helmetmodel:casque-grimpeur', photos: true, fits: true, cut: '', small: '', clipped: '' });
  await shot('chronos');
  await piece('casque-chrono');
  await settled();
  await sleep(1500);
  await steps.mark('chrono porté, sur le vélo de triathlon', { outfit: 'bike:velo-triathlon,helmetmodel:casque-chrono', photos: true, fits: true });
  await shot('chrono');
  if (!shells.chrono) steps.fail('la coque du casque chrono n’a pas été chargée');
  await piece('casque-ecran');
  await settled();
  await sleep(1500);
  await steps.mark('chrono grand écran porté', { outfit: 'bike:velo-triathlon,helmetmodel:casque-ecran', photos: true, fits: true });
  await shot('ecran');
  if (!shells.screen) steps.fail('la coque du chrono grand écran n’a pas été chargée');
  await piece('casque-1989');
  await settled();
  await sleep(1500);
  await steps.mark('chrono de 1989 porté', { outfit: 'bike:velo-triathlon,helmetmodel:casque-1989', photos: true, fits: true });
  await shot('1989');
  if (!shells.tt89) steps.fail('la coque du casque de 1989 n’a pas été chargée');
  await piece('groupe-retour');
  await settled();
  await steps.mark('retour aux casques', { pieces: 'origine,casque-grimpeur,groupe-chrono,casque-boudins,casque-80', outfit: 'bike:velo-triathlon,helmetmodel:casque-1989', fits: true });
  await piece('casque-boudins');
  await settled();
  await sleep(1500);
  await steps.mark('casque à boudins porté', { outfit: 'bike:velo-triathlon,helmetmodel:casque-boudins', photos: true, fits: true });
  await shot('boudins');
  if (!shells.leather) steps.fail('la coque du casque à boudins n’a pas été chargée');
  // Sa couleur est son cuir : le volet Couleur le propose, noir ou marron.
  await part('leather');
  await settled();
  await steps.mark('les cuirs du casque à boudins', { parts: 'leather,helmetmodel', pieces: 'origine,cuir-marron', photos: true, fits: true, small: '', clipped: '' });
  await piece('cuir-marron');
  await settled();
  await sleep(1500);
  await steps.mark('casque à boudins marron porté', { outfit: 'bike:velo-triathlon,helmetmodel:casque-boudins,leather:cuir-marron', photos: true, fits: true });
  await shot('boudins-marron');
  await part('helmetmodel');
  await settled();
  await piece('casque-80');
  await settled();
  await sleep(1500);
  await steps.mark('coque 80-90 portée', { parts: 'helmet,helmetmodel', outfit: 'bike:velo-triathlon,helmetmodel:casque-80,leather:cuir-marron', photos: true, fits: true });
  await shot('80');
  if (!shells.retro) steps.fail('la coque du casque 80-90 n’a pas été chargée');
  await piece('groupe-chrono');
  await settled();
  await piece('casque-chrono');
  await settled();
  await steps.mark('un autre casque : le volet Couleur redevient sa peinture', { parts: 'helmet,helmetmodel', fits: true });

  await page.reload({ waitUntil: 'load' });
  await home();
  await sleep(2500);
  await steps.mark('gardé après un rechargement', { outfit: 'bike:velo-triathlon,helmetmodel:casque-chrono,leather:cuir-marron', open: false });
  await shot('garage');
  // La tenue enregistrée est toujours là : la case du groupe, fermée, la signale.
  await open();
  await slot('helmet');
  await part('helmetmodel');
  await settled();
  await steps.mark('le chrono porté marque sa case', { pieces: 'origine,casque-grimpeur,groupe-chrono,casque-boudins,casque-80', worn: 'groupe-chrono', photos: true, fits: true });
  await page.reload({ waitUntil: 'load' });
  await home();
  await sleep(2500);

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
  await steps.mark('en course à pied, pas de modèle de casque', { slots: 'jersey,shorts,helmet,glasses,shoe,sock', parts: '', fits: true });
  await page.locator('#garage-wardrobe .gw-switch[aria-label="Sport"] button[data-key="bike"]').click();
  await settled();
  await slot('helmet');
  await part('helmetmodel');
  await piece('origine');
  await settled();
  await sleep(1000);
  await steps.mark('retour à l’aéro, le vélo reste', { outfit: 'bike:velo-triathlon,leather:cuir-marron' });
  await shot('aero');

  await page.context().close();
  const failures = [...steps.failures];
  // Le rechargement et le départ interrompent des chargements en cours : WebKit les note sans code de réponse. Une
  // ressource introuvable, elle, dit son code et reste une erreur.
  const real = errors.filter((e) => e !== 'console.error: Failed to load resource');
  if (real.length) failures.push(`erreurs de la page : ${real.join(' | ')}`);
  return { trace: { errors, steps: steps.list }, failures };
};
