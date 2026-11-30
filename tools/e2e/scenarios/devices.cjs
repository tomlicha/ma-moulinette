'use strict';
// Écran Appareils, « Ton garage » (docs/design/accueil-appareils.md) : une affiche par appareil, la seule sortie « Accueil ».
// Premier lancement (silhouettes, « Ton garage est vide »), aide, trainer simulé branché et son cardio relayé (proposé en dev seulement : le
// scénario tourne contre le serveur de dev), débranché, appareils connus mais éteints (rechargement), retour à l'accueil.
// Partout : les affiches tiennent dans l'écran, toutes les cibles font 44 px, rien de l'ancien écran (radar, fiche du
// coureur, « Continuer vers l'accueil »). Téléphone en paysage : deux moitiés bord à bord, aide en plein écran.
// Captures dans `.e2e/devices-<profil>-*.png`.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

const KNOWN = [
  { role: 'trainer', id: 't1', name: 'KICKR 81B5', lastConnectedAt: 1 },
  { role: 'hr', id: 'h1', name: 'TICKR 4A1C', lastConnectedAt: 1 },
];

module.exports = async function devices({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const profile = activeProfile()?.name ?? 'desktop';
  const shot = (name) => screenshot(page, path.join(ROOT, '.e2e', `devices-${profile}-${name}.png`));
  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const text = (id) => page.evaluate((id) => document.getElementById(id)?.textContent?.trim() ?? null, id);
  const waitFor = async (fn, ms = 6000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await fn()) return true;
      await sleep(100);
    }
    return false;
  };
  const openGarage = async () => {
    await page.evaluate(() => (location.hash = '#appareils'));
    await sleep(600);
  };

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const el = (id) => document.getElementById(id);
      const t = (id) => el(id)?.textContent?.trim() ?? null;
      const shown = (id) => !!el(id)?.checkVisibility();
      const garage = document.querySelector('.garage');
      const phone = matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches;
      const posters = [...document.querySelectorAll('.poster')].map((p) => p.getBoundingClientRect());
      // Toutes les cibles visibles de l'écran (aide fermée) : au moins 44 × 44 px.
      const small = [...garage.querySelectorAll('button, a[href], select')]
        .filter((e) => e.checkVisibility() && !e.closest('dialog'))
        .filter((e) => {
          const b = e.getBoundingClientRect();
          return b.height < 43.5 || b.width < 43.5;
        })
        .map((e) => e.id || e.textContent.trim().slice(0, 24));
      const help = el('garage-help');
      const card = help?.open ? help.querySelector('.rider-card').getBoundingClientRect() : null;
      return {
        label,
        phone,
        kicker: t('garage-kicker'),
        title: t('dev-title'),
        trainerLook: el('card-trainer')?.dataset.look ?? null,
        hrLook: el('card-hr')?.dataset.look ?? null,
        trainerName: t('trainer-known'),
        hrName: t('hr-known'),
        trainerHint: t('trainer-hint'),
        state: t('state'),
        hrState: t('state-hr'),
        connectBle: shown('connect-ble') ? t('connect-ble') : null,
        connectHr: shown('connect-hr') ? t('connect-hr') : null,
        simShown: shown('connect-sim'),
        disconnectShown: shown('disconnect'),
        forgetShown: shown('forget-trainer'),
        protocolShown: shown('trainer-protocol'),
        modes: t('caps'),
        oldGone: !el('radar-devices') && !el('rider-open') && !el('go-ride'),
        // Les icônes des pastilles visibles (chevron d'« Accueil », « ? ») se dessinent : une règle d'un autre écran les masquait.
        icons: [...garage.querySelectorAll('.home-top .nav-ico')].filter((i) => i.parentElement.checkVisibility()).every((i) => i.checkVisibility()),
        fits: posters.length === 2 && posters.every((b) => b.top >= 0 && b.bottom <= innerHeight + 0.5 && b.left >= 0 && b.right <= innerWidth + 0.5),
        edgeToEdge: phone ? Math.round(posters[0].left) === 0 && Math.round(posters[1].right) === innerWidth && Math.round(posters[0].top) === 0 && Math.round(posters[0].bottom) === innerHeight : null,
        small: small.join(', '),
        helpOpen: help?.open ?? false,
        helpFull: phone && card ? Math.round(card.width) === innerWidth && Math.round(card.height) === innerHeight : null,
        hash: location.hash,
      };
    }, label),
  );
  const layout = { fits: true, small: '', edgeToEdge: (v) => v === null || v === true, oldGone: true, icons: true };

  await sleep(1500);
  await openGarage();
  await steps.mark('premier lancement', {
    ...layout,
    kicker: /premier lancement/,
    title: 'Ton garage est vide',
    trainerLook: 'empty',
    hrLook: 'empty',
    trainerName: 'Aucun trainer',
    hrName: 'Aucun capteur',
    connectBle: 'Chercher mon trainer',
    connectHr: 'Chercher un capteur',
    simShown: true,
    disconnectShown: false,
    protocolShown: false,
  });
  await shot('vide');

  // L'aide : le lien sous le titre (ordinateur, iPad) ou le « ? » de l'en-tête (téléphone).
  const phone = steps.last.phone;
  await click(phone ? 'garage-help-icon' : 'garage-help-open');
  await sleep(300);
  await steps.mark('aide ouverte', { helpOpen: true, helpFull: (v) => v === null || v === true });
  await shot('aide');
  await page.evaluate(() => document.querySelector('#garage-help [data-close]').click());
  await sleep(200);
  await steps.mark('aide fermée', { helpOpen: false });

  await click('connect-sim');
  await waitFor(async () => (await text('state')) === 'Connecté');
  // Le simulé transmet un cardio, comme un trainer auquel la ceinture est appairée.
  await waitFor(async () => (await text('hr-known')) === 'Cardio du trainer');
  await steps.mark('trainer simulé branché', {
    ...layout,
    title: 'Ton garage',
    state: 'Connecté',
    trainerLook: 'live',
    trainerName: 'Trainer simulé',
    connectBle: null,
    simShown: false,
    disconnectShown: true,
    protocolShown: true,
    modes: /ERG.*SIM/,
    hrLook: 'live',
    hrName: 'Cardio du trainer',
    hrState: 'Par le trainer',
    connectHr: 'Chercher un capteur',
  });
  await shot('branche');

  await click('disconnect');
  await waitFor(async () => (await text('state')) === 'Non connecté');
  // Le simulé n'est pas mémorisé : l'affiche redevient une silhouette.
  await steps.mark('trainer débranché', { state: 'Non connecté', trainerLook: 'empty', title: 'Ton garage est vide', connectBle: 'Chercher mon trainer', hrLook: 'empty', hrState: 'Non connecté' });

  // Des appareils déjà connus, éteints : affiches voilées, « Reconnecter », pilotage réglable, « Oublier ».
  await page.evaluate((known) => localStorage.setItem('mamoulinette.devices', JSON.stringify(known)), KNOWN);
  await page.reload({ waitUntil: 'load' });
  await sleep(2000);
  await openGarage();
  await steps.mark('appareils connus, éteints', {
    ...layout,
    title: 'Ton garage',
    trainerLook: 'known',
    hrLook: 'known',
    trainerName: 'KICKR 81B5',
    hrName: 'TICKR 4A1C',
    connectBle: 'Reconnecter',
    connectHr: 'Reconnecter',
    forgetShown: true,
    // Sur téléphone, le pilotage ne s'affiche qu'une fois le trainer branché : la hauteur manque.
    protocolShown: !phone,
    trainerHint: (v) => typeof v === 'string' && v.length > 0,
  });
  await shot('connus');

  // La seule sortie de l'écran : « Accueil ».
  await page.evaluate(() => document.querySelector('.garage-back').click());
  await sleep(400);
  await steps.mark('retour à l’accueil', { hash: '#accueil' });

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list }, failures };
};
