'use strict';
// Course à pied dans le monde virtuel (docs/design/course-a-pied.md), avec le tapis simulé (proposé en dev seulement : le
// scénario tourne contre le serveur de dev). Garage en course, tapis simulé branché : une marche à 4 km/h n'enregistre
// rien ; « Courir » mène au départ, où la première foulée démarre la course ;
// le HUD montre l'allure, les pas par minute, la zone d'allure et « Tapis » ; le tapis ralentit à 5 km/h : le coureur
// marche ; arrêt de la course : son récapitulatif (« Course terminée », allure moyenne, courbe de vitesse, « Reprendre la
// course »), envoyée à Strava (simulé) en course à pied ; séances en allure : l'écran Séances propose les modèles de course (« Courir »,
// axe en allure), « Courir » sur « 5 × 1 000 m » lance la course et la séance, dont le HUD donne l'allure visée et la
// vitesse de bande ; sans tapis, « Rouler » est bloqué avec sa raison ; retour au vélo : le HUD reparle de
// puissance. Captures dans `.e2e/run-<profil>-*.png` (la vue 3D n'est redessinée que toutes les 30 s en CI).
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

module.exports = async function run({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const profile = activeProfile()?.name ?? 'desktop';
  const shot = (name) => screenshot(page, path.join(ROOT, '.e2e', `run-${profile}-${name}.png`));
  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const text = (id) => page.evaluate((id) => document.getElementById(id)?.textContent?.trim() ?? null, id);
  const go = (hash) => page.evaluate((h) => (location.hash = h), hash);
  const pickSport = (sport) => page.evaluate((s) => document.querySelector(`#garage-sport [data-sport="${s}"]`)?.click(), sport);
  // La vitesse de la bande se règle au curseur « Tapis simulé » du menu de la sortie, comme le fait l'utilisateur.
  const setBelt = (kmh) =>
    page.evaluate((v) => {
      const belt = document.getElementById('belt');
      belt.value = String(v);
      belt.dispatchEvent(new Event('input', { bubbles: true }));
    }, kmh);
  const beltRow = () => page.evaluate(() => ({ shown: !document.getElementById('belt-row').hidden, out: document.getElementById('belt-out').textContent }));
  const waitFor = async (fn, ms = 10_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await fn()) return true;
      await sleep(150);
    }
    return false;
  };

  // Attente d'une vitesse de bande au HUD. Sans carte graphique, la page occupée par la vue 3D ne sert la course que de
  // loin en loin, et la course n'avance que d'une seconde au plus par pas servi : sa vitesse peut demander plus d'une
  // minute à rejoindre celle de la bande. L'attente rend la main dès que la vitesse y est.
  const BELT_WAIT_MS = 150_000;

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const el = (id) => document.getElementById(id);
      const h = (k) => document.querySelector(`#hud [data-h="${k}"]`)?.textContent?.trim() ?? null;
      return {
        label,
        hash: location.hash,
        treadmill: el('state-treadmill')?.textContent?.trim() ?? null,
        homeRideBlocked: el('home-ride')?.getAttribute('aria-disabled') === 'true',
        // Le libellé seul : le bouton porte aussi « Départ… », caché hors départ.
        homeRide: el('home-ride-label')?.textContent?.trim() ?? null,
        homeKicker: el('home-trip-kicker')?.textContent?.trim() ?? null,
        // L'interrupteur du garage : de quel côté est le curseur (translation de la pastille glissante).
        thumb: el('garage-sport') ? getComputedStyle(el('garage-sport'), '::before').translate : null,
        rideToggle: el('ride-toggle')?.textContent?.trim() ?? null,
        powerLab: h('powerLab'),
        pace: h('power'),
        powerUnit: h('powerUnit'),
        cadUnit: h('cadUnit'),
        cadence: h('cad'),
        speed: h('speed'),
        // La colonne « Vitesse » et la moyenne : en séance, à vélo seulement, l'allure est déjà en grand.
        woAverageShown: !!document.querySelector('#hud .hud-wo-avg')?.getClientRects().length,
        woSpeedShown: !!document.querySelector('#hud .hud-speed')?.getClientRects().length,
        zone: h('zone'),
        pctLab: h('pctLab'),
        dot: h('dotTrainerLab'),
        time: h('time'),
        recapOpen: document.getElementById('recap')?.open ?? false,
        recapEyebrow: document.querySelector('#recap [data-r="eyebrow"]')?.textContent?.trim() ?? null,
        recapPaceLab: document.querySelector('#recap [data-r="avgPowerLab"]')?.textContent?.trim() ?? null,
        recapPace: document.querySelector('#recap [data-r="avgPower"]')?.textContent?.trim() ?? null,
        recapCadenceUnit: document.querySelector('#recap [data-r="tTssUnit"]')?.textContent?.trim() ?? null,
        recapBars: document.querySelectorAll('#recap [data-r="chart"] rect').length,
        recapContinue: document.querySelector('#recap [data-r="continueLabel"]')?.textContent?.trim() ?? null,
        // Séances en allure : l'écran Séances, puis le HUD de la séance.
        edRide: el('ed-ride-label')?.textContent?.trim() ?? null,
        edSub: el('ed-sub')?.textContent?.trim() ?? null,
        edRef: document.querySelector('#ed-yaxis .ftp')?.textContent?.trim() ?? null,
        samples: [...document.querySelectorAll('#lib-samples [data-key]')].map((b) => b.getAttribute('data-key')),
        shelf: document.querySelectorAll('#sh-tabs .sh-tab').length ? [...document.querySelectorAll('#sh-tabs .sh-tab')].map((b) => b.textContent.trim()).join('|') : null,
        hudMode: el('hud')?.dataset.mode ?? null,
        stepName: h('stepName'),
        target: h('target'),
        targetUnit: h('targetUnit'),
        belt: h('stepCadence'),
        ergChip: document.querySelector('#hud [data-h="woChip"]')?.hidden ?? null,
      };
    }, label),
  );

  // Strava relié (simulé) : le scénario garde l'adresse de l'envoi, qui doit dire le sport.
  const uploads = [];
  await page.route('**/api/strava/**', (r) => {
    const upload = r.request().url().includes('/api/strava/upload');
    if (upload) uploads.push(new URL(r.request().url()));
    const body = upload ? { activityId: '1', activityUrl: 'https://www.strava.com/activities/1' } : { configured: true, connected: true };
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  // Un capteur de foulée déjà connu : son étalonnage se règle sur son affiche.
  await page.evaluate(() => localStorage.setItem('mamoulinette.devices', JSON.stringify([{ role: 'footpod', id: 'e2e', name: 'Stryd', lastConnectedAt: 1 }])));
  await page.reload({ waitUntil: 'load', timeout: 30_000 });

  await sleep(1500);
  // 1. Garage en course, tapis simulé.
  await go('#appareils');
  await sleep(500);
  await pickSport('run');
  await sleep(500);
  // La pastille glisse : on la mesure une fois arrivée.
  await waitFor(async () => /^100%/.test(await page.evaluate(() => getComputedStyle(document.getElementById('garage-sport'), '::before').translate)));
  await steps.mark('interrupteur du garage sur « Course à pied »', { thumb: /^100%/ });
  await shot('interrupteur');
  // Étalonnage : le capteur affiche 5:18 quand le tapis dit 5:00, le coefficient est 1,060.
  const calibrate = () => page.evaluate(() => { const b = document.getElementById('calibrate-footpod'); return b && !b.hidden ? b.textContent.trim() : null; });
  if (!(await waitFor(async () => (await calibrate()) === 'Étalonner', 15_000))) steps.fail('pas de lien « Étalonner » sur le capteur connu');
  await click('calibrate-footpod');
  await page.fill('#footpod-calibration [data-c="shown"]', '5:18');
  await page.fill('#footpod-calibration [data-c="reference"]', '5:00');
  const fits = await page.evaluate(() => {
    const r = document.querySelector('#footpod-calibration [data-c="save"]').getBoundingClientRect();
    return r.bottom <= innerHeight && r.right <= innerWidth;
  });
  if (!fits) steps.fail('« Enregistrer » de l’étalonnage dépasse de l’écran');
  await shot('etalonnage');
  await page.click('#footpod-calibration [data-c="save"]');
  if (!(await waitFor(async () => (await calibrate()) === 'Étalonné × 1,060'))) steps.fail(`coefficient non gardé : ${await calibrate()}`);
  await click('connect-treadmill-sim');
  await waitFor(async () => (await text('state-treadmill')) === 'Connecté');
  const belt = await beltRow();
  if (!belt.shown) steps.fail('le réglage de vitesse du tapis simulé n’apparaît pas au menu de la sortie');
  await setBelt(12.5);
  const moved = await beltRow();
  if (moved.out !== '12,5 km/h · 4:48 /km') steps.fail(`curseur de la bande : « ${moved.out} »`);
  await go('#accueil');
  await sleep(500);
  await steps.mark('tapis simulé branché : « Courir » libre', { treadmill: 'Connecté', homeRideBlocked: false, homeRide: 'Courir', homeKicker: 'Ta course' });

  // La bande au pas (4 km/h) : marcher n'est pas un départ, rien n'est enregistré et aucun récapitulatif ne s'ouvre.
  await setBelt(4);
  // « Courir » part du garage : il attend que le monde soit prêt (long sans carte graphique, comme dans garage.cjs), sort,
  // puis attend la première foulée au départ, sur l'écran Sortie.
  await click('home-ride');
  const prompt = () => page.evaluate(() => { const p = document.getElementById('ride-start-prompt'); return p.hidden ? null : p.textContent.trim(); });
  // Le monde, la sortie du garage, puis le fondu : sans carte graphique, la page y met parfois plus de 100 s (iPad).
  const leftAt = Date.now();
  if (!(await waitFor(async () => (await prompt()) === 'Cours pour partir', BELT_WAIT_MS))) steps.fail(`au départ : phrase « ${await prompt()} »`);
  console.log(`  sur la route en ${Math.round((Date.now() - leftAt) / 1000)} s`);
  await sleep(10_000);
  // La bande au pas : marcher ne démarre rien, il attend toujours.
  await steps.mark('marche avant la course : rien d’enregistré', { hash: '#sortie', rideToggle: 'Démarrer la course', recapOpen: false });
  if ((await prompt()) !== 'Cours pour partir') steps.fail('la marche a fait partir le coureur');

  // 2. La première foulée lance la course, sans toucher à rien ; le HUD parle d'allure.
  await setBelt(10);
  await waitFor(async () => (await text('ride-toggle')) === 'Arrêter la course', BELT_WAIT_MS);
  if ((await prompt()) !== null) steps.fail('la phrase du départ est restée pendant la course');
  // La bande du tapis simulé accélère d'environ 1 km/h par seconde : on attend qu'elle soit à 10 km/h. La page peut être
  // occupée par la construction de la vue 3D (sans GPU en CI) : délai large.
  const hudText = (k) => page.evaluate((k) => document.querySelector(`#hud [data-h="${k}"]`)?.textContent?.trim() ?? null, k);
  await waitFor(async () => /^(9,[5-9]|10,\d)$/.test((await hudText('speed')) ?? ''), BELT_WAIT_MS);
  await sleep(5000); // assez de course pour que l'enregistrement soit parti
  await steps.mark('course à 10 km/h', {
    hash: '#sortie',
    rideToggle: 'Arrêter la course',
    powerLab: 'Allure',
    powerUnit: '/km',
    pace: /^[5-6]:\d\d$/,
    cadUnit: 'pas/min',
    cadence: (v) => Number(v) >= 150 && Number(v) <= 185,
    speed: /^(9|10),\d$/,
    zone: 'Endurance',
    pctLab: '% du seuil',
    dot: 'Tapis',
  });
  // Le son (son.cjs le suit à vélo) : en courant, rien de soi, ni pédales ni pavés.
  const sound = () => page.evaluate(() => {
    const ride = globalThis.__moulinetteSound?.()?.frame?.ride;
    return ride ? (ride.pedal === 0 && ride.cobbles === 0 ? 'sans pédales' : JSON.stringify(ride)) : 'silence';
  });
  if (!(await waitFor(async () => (await sound()) === 'sans pédales', 20_000))) steps.fail(`son de la course : ${await sound()}`);
  await shot('course');

  // Le menu de la sortie : le curseur du tapis simulé suit la vitesse réglée et y mène la bande.
  await click('ride-menu-open');
  await sleep(400);
  const beltShown = await beltRow();
  if (!beltShown.shown) steps.fail('menu de la sortie : pas de réglage de la bande');
  await shot('menu-tapis');
  await click('ride-menu-close');
  await sleep(300);

  // La bande accélère : le coureur ouvre sa foulée (à voir sur la capture).
  await setBelt(16);
  await waitFor(async () => /^(15,[7-9]|16,\d)$/.test((await hudText('speed')) ?? ''), BELT_WAIT_MS);
  await sleep(2500);
  await steps.mark('course rapide à 16 km/h', { pace: /^3:[4-5]\d$/, cadUnit: 'pas/min' });
  await shot('course-rapide');
  const t1 = steps.last.time;

  // 3. La bande ralentit : le coureur marche, sa zone baisse.
  await setBelt(5);
  await waitFor(async () => /^(5,\d|4,9)$/.test((await hudText('speed')) ?? ''), BELT_WAIT_MS);
  // La vitesse affichée est celle de la bande ; l'allure est celle du coureur, qui la rejoint après (bien plus tard quand
  // la machine est chargée).
  await waitFor(async () => /^1[1-3]:\d\d$/.test((await hudText('power')) ?? ''), BELT_WAIT_MS);
  await sleep(2500);
  await steps.mark('le tapis ralentit : marche', {
    pace: /^1[1-3]:\d\d$/,
    cadence: (v) => Number(v) >= 95 && Number(v) <= 135,
    zone: 'Récupération',
    time: (v) => v !== t1,
  });
  await shot('marche');

  // 4. Arrêt de la course : le récapitulatif s'ouvre, en allure.
  await click('ride-toggle');
  await waitFor(() => page.evaluate(() => document.getElementById('recap')?.open === true), 10_000);
  await steps.mark('course arrêtée : récapitulatif', {
    rideToggle: 'Démarrer la course',
    recapOpen: true,
    recapEyebrow: 'Course terminée',
    recapPaceLab: 'Allure moy.',
    recapPace: /^\d{1,2}:\d\d$/,
    recapCadenceUnit: 'pas/min',
    recapBars: (n) => n > 0,
    recapContinue: 'Reprendre la course',
  });
  if (!(await waitFor(async () => (await sound()) === 'silence', 20_000))) steps.fail(`course arrêtée, le son continue : ${await sound()}`);
  await shot('recap');
  // Envoi à Strava, en course à pied ; puis « Terminer » (retour à l'accueil).
  await page.evaluate(() => document.querySelector('#recap [data-r="send"]')?.click());
  if (!(await waitFor(() => uploads.length > 0, 20_000))) steps.fail('la course n’est pas partie vers Strava');
  else if (uploads[0].searchParams.get('sport') !== 'run') steps.fail(`envoi Strava sans sport=run : ${uploads[0].search}`);
  await sleep(500);
  await page.evaluate(() => document.querySelector('#recap [data-r="finish"]')?.click());
  await sleep(500);
  await steps.mark('récapitulatif refermé', { recapOpen: false, hash: '#accueil' });

  // 5. Séances en allure : l'écran Séances propose les séances de course, en allure, avec « Courir ».
  await go('#seances');
  await waitFor(async () => (await text('ed-ride-label')) === 'Courir', 15_000);
  await page.evaluate(() => document.querySelector('#lib-samples [data-key="sample:course-5x1000"]')?.click());
  await waitFor(async () => /5 × 1 000 m/.test((await page.evaluate(() => document.getElementById('ed-name')?.value)) ?? ''), 10_000);
  await steps.mark('écran Séances en course : modèles de course, axe en allure', {
    edRide: 'Courir',
    edSub: /^Course · /,
    edRef: 'Seuil · 5:00 /km',
    samples: (v) => Array.isArray(v) && v.length === 3 && v.every((k) => k.startsWith('sample:course-')),
    shelf: /Footing\|Tempo\|Seuil\|VMA\|Vitesse/,
  });
  await shot('seances');

  // 6. « Courir » : la course part avec la séance ; le HUD donne l'allure visée et la vitesse à régler sur la bande.
  await setBelt(12);
  await click('ed-ride');
  await waitFor(async () => (await page.evaluate(() => document.getElementById('hud')?.dataset.mode)) === 'workout', 30_000);
  await waitFor(async () => /^\d:\d\d$/.test((await hudText('target')) ?? ''), 30_000);
  await steps.mark('séance de course : allure visée et bande', {
    hash: '#sortie',
    rideToggle: 'Arrêter la course',
    hudMode: 'workout',
    stepName: /^Échauffement/,
    target: /^\d:\d\d$/,
    targetUnit: '/km',
    belt: /^bande à \d+,\d km\/h$/,
    ergChip: true,
    woSpeedShown: false,
    woAverageShown: false,
  });
  await shot('seance');
  // Arrêter la course arrête la séance ; le récapitulatif de la course s'ouvre, refermé sans rien envoyer.
  await click('ride-toggle');
  await waitFor(() => page.evaluate(() => document.getElementById('recap')?.open === true), 10_000);
  await page.evaluate(() => document.querySelector('#recap [data-r="skip"]')?.click());
  await sleep(300);
  await page.evaluate(() => document.querySelector('#recap [data-r="finish"]')?.click());
  await sleep(500);
  await steps.mark('séance de course arrêtée avec la course', { recapOpen: false, rideToggle: 'Démarrer la course', hudMode: 'ride' });

  // 6 bis. « Démarrer la séance » depuis le garage : le même trajet que « Courir », la séance part à la première foulée.
  await go('#accueil');
  await sleep(800);
  await setBelt(10);
  await page.evaluate(() => document.querySelector('[data-wo="sample:course-5x1000"]')?.click());
  await sleep(500);
  const leftHome = await page.evaluate(() => {
    document.querySelector('.wo-start')?.click();
    return location.hash === '#sortie';
  });
  if (leftHome) steps.fail('démarrer la séance de course : écran Sortie tout de suite, sans le trajet dans le garage');
  if (!(await waitFor(async () => (await page.evaluate(() => document.getElementById('hud')?.dataset.mode)) === 'workout', BELT_WAIT_MS))) steps.fail('la séance de course n’a pas démarré au départ');
  await waitFor(async () => (await text('ride-toggle')) === 'Arrêter la course', BELT_WAIT_MS);
  await steps.mark('séance de course depuis le garage', { hash: '#sortie', rideToggle: 'Arrêter la course', hudMode: 'workout' });
  await click('ride-toggle');
  await waitFor(() => page.evaluate(() => document.getElementById('recap')?.open === true), 10_000);
  await page.evaluate(() => document.querySelector('#recap [data-r="skip"]')?.click());
  await sleep(300);
  await page.evaluate(() => document.querySelector('#recap [data-r="finish"]')?.click());
  await sleep(500);

  // 7. Sans tapis, la course ne part pas : le grand bouton propose de le brancher.
  await go('#appareils');
  await sleep(400);
  await click('disconnect-treadmill');
  await waitFor(async () => (await text('state-treadmill')) === 'Non connecté');
  await go('#accueil');
  await sleep(400);
  await steps.mark('sans tapis : « Brancher »', { treadmill: 'Non connecté', homeRideBlocked: false, homeRide: 'Brancher' });

  // 8. Retour au vélo : le HUD reparle de puissance.
  await go('#appareils');
  await sleep(300);
  await pickSport('bike');
  // La pastille glisse : on la mesure une fois revenue, pas après un délai fixe (un runner chargé la laisse en route).
  await waitFor(async () => /^(none|0px|0%)/.test(await page.evaluate(() => getComputedStyle(document.getElementById('garage-sport'), '::before').translate)), 20_000);
  await steps.mark('interrupteur revenu sur « Vélo »', { thumb: /^(none|0px|0%)/ });
  await go('#sortie');
  await waitFor(async () => (await hudText('powerLab')) === 'Puissance 3 s', 30_000);
  await steps.mark('retour au vélo', {
    homeRide: 'Brancher',
    homeKicker: 'Ta sortie', powerLab: 'Puissance 3 s', powerUnit: 'W', cadUnit: 'rpm', dot: 'Home trainer', rideToggle: 'Démarrer la sortie' });

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list }, failures };
};
