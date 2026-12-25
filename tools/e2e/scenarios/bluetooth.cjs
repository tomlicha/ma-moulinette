'use strict';
// Bluetooth indisponible sur l'écran Appareils (docs/design/accueil-appareils.md) : radio éteinte au chargement (étapes et
// lien des réglages selon l'appareil), fermeture, retour de la radio, sélecteur fermé sans choisir, puis navigateur qui
// interdit le Bluetooth à la connexion ; et le rapport envoyé à l'issue d'une connexion. Faux `navigator.bluetooth` : un
// runner n'a pas de radio, et les réglages du système ne s'ouvrent que sur un vrai appareil (le lien est seulement relevé).
// Captures `.e2e/bluetooth-<profil>-*.png`.
const path = require('node:path');
const { ROOT, newContext, sleep, screenshot, activeProfile, watchErrors, goToView, Steps } = require('../lib.cjs');
const { fakeBluefy } = require('./bluefy.cjs');

function fakeRadio() {
  const radio = new EventTarget();
  window.__radio = radio;
  let available = false;
  radio.mode = 'cancel';
  radio.set = (value) => {
    available = value;
    radio.dispatchEvent(new Event('availabilitychanged'));
  };
  radio.getAvailability = async () => available;
  radio.requestDevice = async () => {
    const message = radio.mode === 'cancel' ? 'User cancelled the requestDevice() chooser.' : 'Web Bluetooth API globally disabled.';
    throw Object.assign(new Error(message), { name: 'NotFoundError' });
  };
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: radio });
}

/** Le lien des réglages attendu sur chaque appareil : seuls les ordinateurs Mac et Windows en ont un. */
const settingsFor = (userAgent, touchPoints) =>
  /iPhone|iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)
    ? null
    : /Macintosh/.test(userAgent)
      ? 'x-apple.systempreferences:com.apple.BluetoothSettings'
      : /Windows/.test(userAgent)
        ? 'ms-settings:bluetooth'
        : null;

/** 0 W annoncé en pédalant, puis coupure du trainer : les deux lignes de diagnostic doivent arriver au serveur. */
async function dropReport(browser, url, steps) {
  const context = await newContext(browser, { viewport: { width: 1280, height: 800 } });
  await context.addInitScript(fakeBluefy);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const sent = [];
  const reasons = [];
  await page.route('**/api/**', (r) => {
    const request = r.request();
    if (request.url().includes('/api/logs/ingest')) {
      const report = JSON.parse(request.postData() ?? '{}');
      reasons.push(report.reason);
      sent.push(...(report.entries ?? []).map((e) => e.msg));
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: null, methods: { strava: true, dev: false } }) });
  });
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  await sleep(1500);
  await page.evaluate(() => document.getElementById('connect-ble').click());
  await sleep(2000); // quelques mesures du faux trainer

  await page.evaluate(() => (window.__bluefy.watts = 0));
  const loss = () => sent.find((m) => m.startsWith('puissance perdue'));
  const lossEnd = Date.now() + 50_000; // 10 s d'anomalie, puis l'envoi (jusqu'à 30 s après le rapport précédent)
  while (!loss() && Date.now() < lossEnd) await sleep(500);
  const received = () => `(dernières lignes reçues : ${sent.slice(-5).join(' | ') || 'aucune'})`;
  if (!loss()) steps.fail(`la perte de puissance n’est pas arrivée au serveur ${received()}`);
  else if (!/0 W depuis .*90 tr\/min.*page visible, trames : Indoor Bike Data \[44 00 /.test(loss())) steps.fail(`ligne de perte de puissance incomplète : ${loss()}`);
  await page.evaluate(() => (window.__bluefy.watts = 180));
  await sleep(1500);

  await page.evaluate(() => window.__bluefy.drop());
  const end = Date.now() + 45_000;
  const line = () => sent.find((m) => m.startsWith('coupure du trainer'));
  while (!line() && Date.now() < end) await sleep(500);
  if (!line()) steps.fail(`la coupure du trainer n’est pas arrivée au serveur ${received()}`);
  else if (!/180 W .*90 tr\/min .*page visible/.test(line())) steps.fail(`ligne de coupure incomplète : ${line()}`);

  // Bluefy ne sait pas reconnecter au lancement : le serveur ne l'apprend qu'une fois par appareil, pas à chaque page.
  for (let i = 0; i < 2; i++) {
    await page.reload({ waitUntil: 'load', timeout: 30_000 });
    await sleep(2000);
  }
  const launches = reasons.filter((r) => r === 'launch-unavailable').length;
  if (launches !== 1) steps.fail(`« reconnexion non proposée » envoyée ${launches} fois au lieu d'une (rapports : ${reasons.join(', ')})`);
  await context.close();
  return line();
}

/**
 * En séance, coupure puis reconnexion d'un trainer lent à accuser réception : la dernière consigne écrite doit être la
 * puissance (0x05) et non la pente du parcours (0x11), qui le sortirait de l'ERG jusqu'au palier suivant.
 */
async function ergAfterReconnect(browser, url, steps) {
  const context = await newContext(browser, { viewport: { width: 1280, height: 800 } });
  await context.addInitScript(fakeBluefy);
  // Un palier à puissance constante prévu aujourd'hui : choisi d'office, et rien ne renvoie sa consigne avant la fin.
  await context.addInitScript(() => {
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const workout = { id: 'palier', name: 'Un seul palier', blocks: [{ type: 'steady', durationS: 1800, power: 0.65 }], source: { provider: 'nolio', externalId: 'palier', scheduledAt: day }, updatedAt: Date.now() };
    localStorage.setItem('mamoulinette.workouts', JSON.stringify([workout]));
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.route('**/api/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: null, methods: { strava: true, dev: false } }) }),
  );
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  await sleep(1500);
  await page.evaluate(() => document.getElementById('connect-ble').click());
  await sleep(1000);
  await page.evaluate(() => (location.hash = '#sortie'));

  /** Les consignes écrites depuis la `from`-ième écriture : puissance (0x05) ou pente (0x11). */
  const orders = (from) => page.evaluate((from) => window.__bluefy.writes.slice(from).map((b) => b[0]).filter((op) => op === 0x05 || op === 0x11), from);
  const until = async (from, op) => {
    const end = Date.now() + 30_000;
    while (!(await orders(from)).includes(op) && Date.now() < end) await sleep(200);
    return (await orders(from)).includes(op);
  };
  if (!(await until(0, 0x05))) steps.fail('séance : aucune consigne ERG écrite avant la coupure');

  const from = await page.evaluate(() => {
    window.__bluefy.ackMs = 600;
    window.__bluefy.drop();
    return window.__bluefy.writes.length;
  });
  if (!(await until(from, 0x05))) steps.fail('séance : aucune consigne ERG écrite après la reconnexion');
  // Le temps que tout ce qui attendait son tour soit écrit : la page se fige pendant que la vue 3D se construit (sans GPU).
  await sleep(6000);
  if ((await orders(from)).at(-1) !== 0x05) await sleep(15_000);
  const after = await orders(from);
  if (after.at(-1) !== 0x05) steps.fail(`après la reconnexion, le trainer finit hors de l'ERG (consignes : ${after.map((op) => (op === 0x05 ? 'ERG' : 'pente')).join(', ')})`);
  await context.close();
  return { after };
}

module.exports = async function bluetooth({ browser, url }) {
  const context = await newContext(browser, { viewport: { width: 1280, height: 800 } });
  await context.addInitScript(fakeRadio);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  watchErrors(page, errors);
  const reports = [];
  const sent = []; // les lignes du journal reçues par le serveur, quel que soit le motif du rapport
  await page.route('**/api/**', (r) => {
    const request = r.request();
    if (request.url().includes('/api/logs/ingest')) {
      const report = JSON.parse(request.postData() ?? '{}');
      reports.push(report.reason);
      sent.push(...(report.entries ?? []).map((e) => e.msg));
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: null, methods: { strava: true, dev: false } }) });
  });
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  await sleep(1500);
  await goToView(page, 'appareils');
  await sleep(600);

  const profile = activeProfile()?.name ?? 'desktop';
  const shot = (name) => screenshot(page, path.join(ROOT, '.e2e', `bluetooth-${profile}-${name}.png`));
  const click = (id) => page.evaluate((id) => document.getElementById(id).click(), id);
  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const el = (id) => document.getElementById(id);
      const panel = el('bt-alert');
      const shown = panel.checkVisibility();
      const phone = matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches;
      const box = panel.querySelector('.rider-card').getBoundingClientRect();
      const pictures = [...el('bt-alert-steps').querySelectorAll('svg, img')].filter((s) => s.getBoundingClientRect().height >= 40).length;
      const photos = [...el('bt-alert-steps').querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth > 0).length;
      // Les captures : l'une sous l'autre, en pleine largeur de la liste (moins la colonne du numéro).
      const shots = [...el('bt-alert-steps').querySelectorAll('img')].map((i) => i.getBoundingClientRect());
      const list = el('bt-alert-steps').getBoundingClientRect();
      const stacked = shots.length === 2 && shots[1].top >= shots[0].bottom && shots.every((b) => b.width >= list.width - 40);
      const permission = el('bt-alert-permission').checkVisibility() ? el('bt-alert-permission').getAttribute('href') : null;
      const small = [...panel.querySelectorAll('a, button')]
        .filter((e) => e.checkVisibility())
        .filter((e) => e.getBoundingClientRect().height < 43.5)
        .map((e) => e.id);
      return {
        label,
        shown,
        title: shown ? el('bt-alert-title').textContent : null,
        steps: shown ? el('bt-alert-steps').children.length : 0,
        pictures: shown ? pictures : 0,
        photos: shown ? photos : 0,
        stacked: shown && stacked,
        permission: shown ? permission : null,
        settings: el('bt-alert-settings').checkVisibility() ? el('bt-alert-settings').getAttribute('href') : null,
        copy: el('bt-alert-copy').checkVisibility(),
        state: el('state').textContent.trim(),
        small: small.join(', '),
        // Dans l'écran ; sur téléphone, bord à bord.
        placed: !shown || (phone ? Math.round(box.width) === innerWidth && Math.round(box.height) === innerHeight : box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight),
      };
    }, label),
  );

  const expected = settingsFor(...(await page.evaluate(() => [navigator.userAgent, navigator.maxTouchPoints])));
  // Les vraies captures et le lien des autorisations : sur Mac seulement.
  const onMac = expected?.startsWith('x-apple') ?? false;
  await sleep(500);
  await steps.mark('radio éteinte', {
    photos: onMac ? 2 : 0,
    stacked: onMac,
    permission: (v) => v === (onMac ? 'x-apple.systempreferences:com.apple.preference.security?Privacy_Bluetooth' : null),
    shown: true, title: /pas disponible/, steps: 3, pictures: 3, settings: (v) => v === expected, copy: false, small: '', placed: true });
  await shot('eteint');

  await click('bt-alert-close');
  await steps.mark('fermé par le coureur', { shown: false });

  await page.evaluate(() => window.__radio.set(true));
  await sleep(300);
  await page.evaluate(() => window.__radio.set(false));
  await sleep(300);
  await steps.mark('radio de nouveau coupée', { shown: true });
  // La modale suit l'écran un tour après l'ancre, qui tarde sur une machine chargée : on attend son état, puis on le juge.
  const goTo = async (hash, open) => {
    await page.evaluate((hash) => (location.hash = hash), hash);
    await page.waitForFunction((open) => document.getElementById('bt-alert').open === open, open, { timeout: 30_000 }).catch(() => {});
  };
  await goTo('#accueil', false);
  await steps.mark('parti à l’accueil : la modale se ferme', { shown: false });
  await goTo('#appareils', true);
  await steps.mark('revenu : elle se rouvre', { shown: true });
  await page.evaluate(() => window.__radio.set(true));
  await sleep(300);
  await steps.mark('radio revenue', { shown: false });

  await click('connect-ble');
  await sleep(6500); // le rapport part 5 s après l'issue
  await steps.mark('sélecteur fermé sans choisir', { shown: false, state: 'Non connecté' });
  const received = (line) => sent.some((msg) => msg.includes(line));
  if (!received('aucun appareil choisi')) steps.fail(`le sélecteur fermé n'est pas arrivé au serveur (rapports : ${reports.join(', ') || 'aucun'})`);

  await page.evaluate(() => (window.__radio.mode = 'blocked'));
  await click('connect-ble');
  await sleep(500);
  await steps.mark('navigateur qui interdit le Bluetooth', { shown: true, title: /bloque/, pictures: 3, copy: true, settings: null, small: '', placed: true });
  await shot('bloque');
  await sleep(6000);
  if (!received('globally disabled')) steps.fail(`la connexion refusée n'est pas arrivée au serveur (rapports : ${reports.join(', ') || 'aucun'})`);

  const drop = await dropReport(browser, url, steps);
  await ergAfterReconnect(browser, url, steps);

  const failures = [...steps.failures];
  // Le refus de connexion est voulu : seules les autres erreurs de la page comptent.
  const unexpected = errors.filter((e) => !/globally disabled/.test(e));
  if (unexpected.length) failures.push(`erreurs de la page : ${unexpected.join(' | ')}`);
  await context.close();
  return { trace: { errors, reports, drop, steps: steps.list }, failures };
};
