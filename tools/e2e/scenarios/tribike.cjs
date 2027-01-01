'use strict';
// Le vélo de triathlon au vestiaire du garage : on le choisit (tous l'ont), puis ses options gagnées aux niveaux (roue
// avant à bâtons, roue pleine, bidon entre les prolongateurs, bidon de selle), seedées ici comme des choix déjà faits. Vérifie que les cases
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
    localStorage.setItem('mamoulinette.wardrobe', JSON.stringify({ choices: { 5: 'roue-pleine', 10: 'bidon-avant', 15: 'bidon-selle', 20: 'roue-batons' }, outfit: {} }));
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
  await steps.mark('vélo : dix emplacements', { open: true, fits: true, small: '', clipped: '', slots: 'bike,frame,tape,saddle,tyre,wheels,frontwheel,wheel,frontbottle,rearbottle' });

  await slot('bike');
  await settled();
  // La Classique est à vendre à la boutique : elle se propose après les vélos de chacun.
  await steps.mark('les vélos', { pieces: 'origine,velo-triathlon,velo-classique', photos: true, fits: true });
  await shot('modele');
  await piece('velo-triathlon');
  await settled();
  // Il vient sur ses roues à rayons : aucune option n'est portée tant qu'on n'en choisit pas.
  await steps.mark('triathlon porté, roues d’origine', { outfit: 'bike:velo-triathlon', fits: true });
  await sleep(1500);
  await shot('triathlon');
  if (!models.includes('bike-tri')) steps.fail('le modèle du vélo de triathlon n’a pas été chargé');

  for (const [s, id, name] of [['frontwheel', 'roue-batons', 'batons'], ['wheel', 'roue-pleine', 'roue'], ['frontbottle', 'bidon-avant', 'bidon-avant'], ['rearbottle', 'bidon-selle', 'bidon-selle']]) {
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

  // Fermée avant la suite : restée sur la Sortie, elle construit et redessine la vue 3D au processeur (runners sans GPU) et
  // ralentit la page des déblocages, dont les photos des pièces ont alors dépassé leur délai.
  await page.context().close();

  const offers = await unlock(browser, url, profile);
  const failures = [...steps.failures, ...offers.failures];
  if (errors.length || offers.errors.length) failures.push(`erreurs de la page : ${[...errors, ...offers.errors].join(' | ')}`);
  return { trace: { errors, steps: [...steps.list, ...offers.steps] }, failures };
};

/**
 * Les roues se débloquent vraiment en montant de niveau : un carnet de vingt sorties (niveau 5), les choix des niveaux 2 à 4
 * faits, le vestiaire propose au niveau 5 les deux roues ; on prend celle à bâtons, qui monte le vélo de triathlon.
 */
async function unlock(browser, url, profile) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  page.setDefaultTimeout(60_000);
  const rides = Array.from({ length: 20 }, (_, i) => {
    const startMs = Date.now() - (i + 2) * 86_400_000;
    return {
      v: 1, id: `vieux${i}`, startMs, endMs: startMs + 1_800_000, updatedAt: startMs, day: new Date(startMs).toISOString().slice(0, 10), startMinute: 720,
      movingS: 1800, pedalingS: 1750, distanceM: 14_000, climbM: 0, workKj: 270, load: 30, ftpW: 200, massKg: 75,
      best: { s5: 20, s60: 15, s300: 10, s1200: 5 }, maxSpeedKmh: 42, spinS: 0, togetherS: 0, courseId: 'col', roads: [], workouts: [], simulated: false,
    };
  });
  await page.evaluate((rides) => {
    for (const ride of rides) localStorage.setItem(`mamoulinette.ride.${ride.id}`, JSON.stringify(ride));
    localStorage.setItem('mamoulinette.rides', JSON.stringify({ owner: null, rev: 0, ids: rides.map((r) => r.id), dirty: [] }));
    localStorage.setItem('mamoulinette.wardrobe', JSON.stringify({ choices: { 2: 'jersey-corail', 3: 'sock-soleil', 4: 'frame-azur' }, outfit: {} }));
  }, rides);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('[data-view="accueil"] .home')?.dataset.garage, null, { timeout: 60_000 });
  await sleep(800);
  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const panel = document.getElementById('garage-wardrobe');
      const saved = JSON.parse(localStorage.getItem('mamoulinette.wardrobe'));
      return {
        label,
        offers: [...panel.querySelectorAll('.gw-offer')].map((e) => e.dataset.piece).join(','),
        outfit: Object.entries(saved.outfit).sort().map(([k, v]) => `${k}:${v}`).join(','),
        level5: saved.choices[5] ?? '',
      };
    }, label),
  );
  if ((await page.evaluate(() => document.querySelector('.home').dataset.garage)) === 'ready') {
    await page.locator('[data-spot="wardrobe"]').click();
    await page.locator('#garage-wardrobe [data-c="choose"]').click();
    await steps.mark('niveau 5 : les deux roues proposées', { offers: (o) => o.includes('roue-batons') && o.includes('roue-pleine'), outfit: '' });
    // Chaque carte finit par montrer sa pièce (photo du modèle, ou son dessin à défaut). La durée est écrite au journal :
    // de quoi voir venir un dépassement du délai.
    const t0 = Date.now();
    await page.waitForFunction(() => [...document.querySelectorAll('#garage-wardrobe .gw-offer .gw-art')].every((a) => !a.classList.contains('gw-wait') && a.querySelector('img, svg')), null, { timeout: 90_000 });
    console.log(`    tribike : photos des deux roues en ${Math.round((Date.now() - t0) / 1000)} s`);
    await page.locator('#garage-wardrobe .gw-offer[data-piece="roue-batons"]').click();
    await sleep(1500);
    await steps.mark('essayer ne garde rien', { level5: '', outfit: '' });
    await screenshot(page, path.join(ROOT, '.e2e', `tribike-${profile}-offre.png`));
    await page.locator('#garage-wardrobe [data-c="take"]').click();
    await steps.mark('roue à bâtons prise', { level5: 'roue-batons', outfit: 'bike:velo-triathlon,frontwheel:roue-batons' });
  }
  await page.context().close();
  return { errors, steps: steps.list, failures: steps.failures };
}
