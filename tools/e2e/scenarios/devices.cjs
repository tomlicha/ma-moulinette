'use strict';
// Écran Appareils, « Ton garage » (docs/design/accueil-appareils.md) : une affiche par appareil, la seule sortie « Accueil ».
// Premier lancement (silhouettes, « Ton garage est vide »), aide, trainer simulé branché et son cardio relayé (proposé en dev seulement : le
// scénario tourne contre le serveur de dev), débranché, appareils connus mais éteints (rechargement), retour à l'accueil.
// Course à pied (proposée en dev) : interrupteur Vélo / Course, affiches Tapis, Capteur de foulée et Cardio, tapis simulé
// branché puis débranché, tapis et capteur connus mais éteints.
// Partout : les affiches tiennent dans l'écran, toutes les cibles font 44 px, rien de l'ancien écran (radar, fiche du
// coureur, « Continuer vers l'accueil »). Téléphone en paysage : deux moitiés (trois tiers en course) bord à bord, aide en plein écran.
// Captures dans `.e2e/devices-<profil>-*.png`.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

const KNOWN = [
  { role: 'trainer', id: 't1', name: 'KICKR 81B5', lastConnectedAt: 1 },
  { role: 'hr', id: 'h1', name: 'TICKR 4A1C', lastConnectedAt: 1 },
  { role: 'treadmill', id: 'r1', name: 'WalkingPad R2', lastConnectedAt: 1 },
  { role: 'footpod', id: 'f1', name: 'Stryd', lastConnectedAt: 1 },
  { role: 'cadence', id: 'c1', name: 'Wahoo CADENCE 1A2B', lastConnectedAt: 1 },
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
    // Machine chargée (CI) : l'écran peut tarder à paraître ; on attend ses affiches, puis qu'il se pose.
    await waitFor(() => page.evaluate(() => [...document.querySelectorAll('.poster')].some((p) => p.checkVisibility())), 20_000);
    await sleep(600);
  };

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const el = (id) => document.getElementById(id);
      const t = (id) => el(id)?.textContent?.trim() ?? null;
      const shown = (id) => !!el(id)?.checkVisibility();
      const garage = document.querySelector('.garage');
      const phone = matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches;
      const sport = garage.dataset.sport;
      // Les affiches montrées, de gauche à droite (en course, l'ordre CSS met le tapis devant).
      const posters = [...document.querySelectorAll('.poster')]
        .filter((p) => p.checkVisibility())
        .map((p) => p.getBoundingClientRect())
        .sort((a, b) => a.left - b.left);
      const want = sport === 'run' ? 3 : 2;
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
      // Le jambage du « g » reste au-dessus de l'interrupteur : ligne de base du titre, plus la descente du glyphe dessinée.
      const titleClear = () => {
        const h1 = el('dev-title');
        if (!h1.checkVisibility() || !shown('garage-sport')) return null;
        const probe = document.createElement('span');
        probe.style.cssText = 'display:inline-block;width:0;height:0';
        h1.append(probe);
        const baseline = probe.getBoundingClientRect().bottom;
        probe.remove();
        const style = getComputedStyle(h1);
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        return Math.floor(el('garage-sport').getBoundingClientRect().top - baseline - ctx.measureText('g').actualBoundingBoxDescent);
      };
      return {
        label,
        phone,
        titleClear: titleClear(),
        kicker: t('garage-kicker'),
        title: t('dev-title'),
        trainerLook: el('card-trainer')?.dataset.look ?? null,
        hrLook: el('card-hr')?.dataset.look ?? null,
        trainerName: t('trainer-known'),
        hrName: t('hr-known'),
        // L'affiche du capteur cardiaque garde sa ceinture (halo, fantôme, appareil) ; seul le personnage ne la porte pas.
        hrDrawings: document.querySelectorAll('#card-hr :is(.poster-dev, .poster-ghost, .poster-halo)').length,
        trainerHint: t('trainer-hint'),
        state: t('state'),
        hrState: t('state-hr'),
        connectBle: shown('connect-ble') ? t('connect-ble') : null,
        connectHr: shown('connect-hr') ? t('connect-hr') : null,
        simShown: shown('connect-sim'),
        disconnectShown: shown('disconnect'),
        cadenceAddShown: shown('cadence-add'),
        cadenceRow: shown('cadence-row') ? t('cadence-row-state') : null,
        cadenceOpen: el('cadence-dialog')?.open ?? false,
        cadenceRpm: t('cadence-rpm'),
        cadenceForgetShown: shown('forget-cadence'),
        forgetShown: shown('forget-trainer'),
        protocolShown: shown('trainer-protocol'),
        modes: t('caps'),
        sport,
        sportShown: shown('garage-sport'),
        treadmillLook: el('card-treadmill')?.dataset.look ?? null,
        footpodLook: el('card-footpod')?.dataset.look ?? null,
        treadmillName: t('treadmill-known'),
        footpodName: t('footpod-known'),
        treadmillState: t('state-treadmill'),
        treadmillChips: t('treadmill-caps'),
        connectTreadmill: shown('connect-treadmill') ? t('connect-treadmill') : null,
        connectFootpod: shown('connect-footpod') ? t('connect-footpod') : null,
        treadmillSimShown: shown('connect-treadmill-sim'),
        disconnectTreadmillShown: shown('disconnect-treadmill'),
        forgetRunShown: shown('forget-treadmill') && shown('forget-footpod'),
        trainerShown: shown('card-trainer'),
        hrShown: shown('card-hr'),
        helpLink: t('garage-help-open'),
        helpTitle: t('garage-help-title'),
        // L'aide ne montre que les conseils du sport choisi.
        helpTips: [...document.querySelectorAll('#garage-help .garage-tips')].filter((o) => getComputedStyle(o).display !== 'none').map((o) => o.dataset.sport).join(','),
        // Chaque intitulé d'affiche tient sur une ligne (sur téléphone en course, le cardio devient « Cardio »).
        kickersOneLine: [...document.querySelectorAll('.poster-head .home-kicker')]
          .filter((k) => k.checkVisibility())
          .every((k) => k.getBoundingClientRect().height < 2 * parseFloat(getComputedStyle(k).fontSize)),
        oldGone: !el('radar-devices') && !el('rider-open') && !el('go-ride'),
        // Les icônes des pastilles visibles (chevron d'« Accueil », « ? ») se dessinent : une règle d'un autre écran les masquait.
        icons: [...garage.querySelectorAll('.home-top .nav-ico')].filter((i) => i.parentElement.checkVisibility()).every((i) => i.checkVisibility()),
        fits: posters.length === want && posters.every((b) => b.top >= 0 && b.bottom <= innerHeight + 0.5 && b.left >= 0 && b.right <= innerWidth + 0.5),
        edgeToEdge: phone && posters.length ? Math.round(posters[0].left) === 0 && Math.round(posters[posters.length - 1].right) === innerWidth && Math.round(posters[0].top) === 0 && Math.round(posters[0].bottom) === innerHeight : null,
        small: small.join(', '),
        helpOpen: help?.open ?? false,
        helpFull: phone && card ? Math.round(card.width) === innerWidth && Math.round(card.height) === innerHeight : null,
        hash: location.hash,
      };
    }, label),
  );
  const layout = { titleClear: (v) => v === null || v >= 2, fits: true, small: '', edgeToEdge: (v) => v === null || v === true, oldGone: true, icons: true };
  // En course, trois affiches : chaque intitulé doit tenir sur une ligne (le cardio y devient « Cardio »).
  const runLayout = { ...layout, kickersOneLine: true };

  await sleep(1500);
  await openGarage();
  // Le capteur de cadence est chargé après le garage : on attend son lien, puis sa ligne.
  const shown = (id) => page.evaluate((id) => !!document.getElementById(id)?.checkVisibility(), id);
  await waitFor(() => shown('cadence-add'), 20_000);
  await steps.mark('premier lancement', {
    ...layout,
    kicker: /premier lancement/,
    title: 'Ton garage est vide',
    trainerLook: 'empty',
    hrLook: 'empty',
    trainerName: 'Aucun trainer',
    hrName: 'Aucun capteur',
    hrDrawings: 3,
    connectBle: 'Chercher mon trainer',
    connectHr: 'Chercher un capteur',
    simShown: true,
    disconnectShown: false,
    protocolShown: false,
    cadenceAddShown: true,
    cadenceRow: null,
  });
  await shot('vide');

  // Capteur de cadence, facultatif : le lien ouvre sa fenêtre ; le simulé donne 92 tr/min, repris sur l'affiche du trainer.
  await click('cadence-add');
  await sleep(300);
  await steps.mark('capteur de cadence : fenêtre', { cadenceOpen: true, cadenceRpm: '–' });
  await click('connect-cadence-sim');
  await waitFor(async () => (await text('cadence-rpm')) === '92');
  await steps.mark('capteur de cadence simulé branché', { cadenceRpm: '92' });
  await shot('cadence-fenetre');
  await page.evaluate(() => document.querySelector('#cadence-dialog [data-close]').click());
  await sleep(200);
  await steps.mark('capteur de cadence : ligne du trainer', { ...layout, cadenceOpen: false, cadenceAddShown: false, cadenceRow: '92 tr/min' });
  await shot('cadence-ligne');
  await click('disconnect-cadence');
  // Le simulé n'est pas mémorisé : le lien revient.
  await waitFor(async () => (await text('cadence-rpm')) === '–');
  await steps.mark('capteur de cadence débranché', { cadenceAddShown: true, cadenceRow: null });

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

  // Course à pied : l'interrupteur montre le tapis, le capteur de foulée et le cardio, à la place du trainer.
  const pickSport = (sport) => page.evaluate((sport) => document.querySelector(`#garage-sport [data-sport="${sport}"]`)?.click(), sport);
  await pickSport('run');
  await sleep(300);
  await steps.mark('course : garage vide', {
    ...runLayout,
    sport: 'run',
    sportShown: true,
    trainerShown: false,
    hrShown: true,
    title: 'Ton garage est vide',
    treadmillLook: 'empty',
    footpodLook: 'empty',
    treadmillName: 'Aucun tapis',
    footpodName: 'Aucun capteur',
    connectTreadmill: 'Chercher mon tapis',
    connectFootpod: 'Chercher un capteur',
    treadmillSimShown: true,
    disconnectTreadmillShown: false,
    helpLink: "Ton tapis n'apparaît pas ?",
    helpTitle: "Ton tapis n'apparaît pas ?",
    helpTips: 'run',
  });
  await shot('course-vide');

  await click('connect-treadmill-sim');
  await waitFor(async () => (await text('state-treadmill')) === 'Connecté');
  await steps.mark('course : tapis simulé branché', {
    ...runLayout,
    title: 'Ton garage',
    treadmillLook: 'live',
    treadmillName: 'Tapis simulé',
    treadmillState: 'Connecté',
    treadmillChips: /Inclinaison/,
    connectTreadmill: null,
    treadmillSimShown: false,
    disconnectTreadmillShown: true,
  });
  await shot('course-branche');

  await click('disconnect-treadmill');
  await waitFor(async () => (await text('state-treadmill')) === 'Non connecté');
  // Le tapis simulé n'est pas mémorisé : silhouette de nouveau.
  await steps.mark('course : tapis débranché', { treadmillLook: 'empty', treadmillState: 'Non connecté', connectTreadmill: 'Chercher mon tapis', title: 'Ton garage est vide' });

  // Retour au vélo : le choix est retenu d'une visite à l'autre.
  await pickSport('bike');
  await sleep(300);
  await steps.mark('retour au vélo', { ...layout, sport: 'bike', trainerShown: true, hrShown: true, treadmillLook: (v) => v !== null, helpLink: "Ton trainer n'apparaît pas ?", helpTips: 'bike' });

  // Des appareils déjà connus, éteints : affiches voilées, « Reconnecter », pilotage réglable, « Oublier ».
  await page.evaluate((known) => localStorage.setItem('mamoulinette.devices', JSON.stringify(known)), KNOWN);
  await page.reload({ waitUntil: 'load' });
  await sleep(2000);
  await openGarage();
  await waitFor(() => shown('cadence-row'), 20_000);
  await steps.mark('appareils connus, éteints', {
    cadenceRow: 'Non connecté',
    ...layout,
    title: 'Ton garage',
    trainerLook: 'known',
    hrLook: 'known',
    trainerName: 'KICKR 81B5',
    hrName: 'TICKR 4A1C',
    connectBle: 'Reconnecter',
    connectHr: 'Reconnecter',
    forgetShown: true,
    cadenceAddShown: false,
    // Sur téléphone, le pilotage ne s'affiche qu'une fois le trainer branché : la hauteur manque.
    protocolShown: !phone,
    trainerHint: (v) => typeof v === 'string' && v.length > 0,
  });
  await shot('connus');

  // Capteur connu, oublié depuis sa fenêtre : le lien revient.
  await click('cadence-row');
  await sleep(300);
  await steps.mark('capteur de cadence connu', { cadenceOpen: true, cadenceForgetShown: true });
  await click('forget-cadence');
  await sleep(300);
  await page.evaluate(() => document.querySelector('#cadence-dialog [data-close]').click());
  await sleep(200);
  await steps.mark('capteur de cadence oublié', { ...layout, cadenceAddShown: true, cadenceRow: null });

  await pickSport('run');
  await sleep(300);
  await steps.mark('course : appareils connus, éteints', {
    ...runLayout,
    sport: 'run',
    title: 'Ton garage',
    treadmillLook: 'known',
    footpodLook: 'known',
    treadmillName: 'WalkingPad R2',
    footpodName: 'Stryd',
    connectTreadmill: 'Reconnecter',
    connectFootpod: 'Reconnecter',
    forgetRunShown: true,
  });
  await shot('course-connus');
  await page.reload({ waitUntil: 'load' });
  await sleep(2000);
  await openGarage();
  await steps.mark('course retenue au rechargement', { sport: 'run', trainerShown: false });

  // La seule sortie de l'écran : « Accueil ».
  await page.evaluate(() => document.querySelector('.garage-back').click());
  await sleep(400);
  await steps.mark('retour à l’accueil', { hash: '#accueil' });

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list }, failures };
};
