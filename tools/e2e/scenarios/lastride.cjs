'use strict';
// Sauvegarde de la dernière sortie, compte et serveur simulés, trainer simulé : la sortie terminée part vers le compte
// (après un premier échec, au retour du réseau), l'ordinateur du garage (la pastille dans l'ancien menu) la rend à télécharger, un appareil neuf la synchronise
// (Strava et intervals.icu d'un seul bouton) seulement sur un clic, et un visiteur ne voit rien.
const path = require('node:path');
const { openPage, sleep, Steps, screenshot, ROOT, activeProfile, openComputer, backdateClock } = require('../lib.cjs');

const RIDE_START = 'Démarrer la sortie';
const RIDE_STOP = 'Arrêter la sortie';
const CHIP = 'home-lastride-chip';
const ENTRY = 'garage-lastride';

module.exports = async function lastride({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);

  const user = { id: 'u1', displayName: 'Tom', nameConfirmed: true };
  // Strava éteint pendant la sortie : le récapitulatif ne doit rien envoyer de son côté.
  const server = { user, strava: false, saved: null, failNext: true, posts: 0, calls: 0, sends: [], notebook: [] };
  await page.route(
    (u) => u.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request();
      const { pathname, searchParams } = new URL(request.url());
      const body = () => JSON.parse(request.postData() || '{}');
      const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
      if (pathname === '/api/auth/me') return json({ user: server.user, methods: { strava: true, dev: false } });
      if (pathname === '/api/sync') return json({ rev: 0, more: false, items: [], rejected: [] });
      if (pathname === '/api/rides') return json({ rev: body().since, more: false, rides: [], rejected: [] });
      if (pathname === '/api/strava/status') return json({ configured: server.strava, connected: server.strava });
      if (pathname === '/api/integrations/intervals/status') return json({ configured: server.strava, connected: server.strava });
      if (pathname === '/api/integrations/intervals/upload') {
        server.notebook.push({ externalId: searchParams.get('externalId'), bytes: request.postDataBuffer()?.length ?? 0 });
        return json({ created: true });
      }
      if (pathname === '/api/strava/upload') {
        server.sends.push({ externalId: searchParams.get('externalId'), name: searchParams.get('name'), bytes: request.postDataBuffer()?.length ?? 0 });
        return json({ activityId: '1', activityUrl: 'https://www.strava.com/activities/1' });
      }
      if (pathname === '/api/last-ride') {
        server.calls++;
        if (request.method() === 'GET') {
          if (!server.saved) return json({ ride: null });
          const { fit, ...meta } = server.saved;
          return json({ ride: meta });
        }
        server.posts++;
        if (server.failNext) {
          server.failNext = false;
          return json({ error: 'unavailable' }, 503);
        }
        server.saved = body();
        return json({ saved: true });
      }
      if (pathname === '/api/last-ride/fit') {
        server.calls++;
        return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: Buffer.from(server.saved.fit, 'base64') });
      }
      return json({});
    },
  );
  // La salle temps réel n'est pas l'affaire de ce scénario : sa connexion est refusée aussitôt.
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());
  await page.reload();
  await sleep(1500);

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const text = (id) => page.evaluate((id) => document.getElementById(id)?.textContent?.trim() ?? null, id);
  const shown = (id) => page.evaluate((id) => !!document.getElementById(id)?.getClientRects().length, id);
  const offered = () => page.evaluate((id) => document.getElementById(id)?.hidden === false, ENTRY);
  const goTo = (hash) => page.evaluate((h) => (location.hash = h), hash);
  async function until(check, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await check()) return true;
      await sleep(250);
    }
    return false;
  }
  const steps = new Steps(async (label) => ({
    label,
    chip: await shown(CHIP),
    entry: await offered(),
    pending: await page.evaluate(() => localStorage.getItem('mamoulinette.lastride.pending') !== null),
    saved: !!server.saved,
    sends: server.sends.length,
    notebook: server.notebook.length,
  }));

  /** La fenêtre et ses boutons : entiers dans l'écran, cibles de 44 px. */
  const layout = () =>
    page.evaluate((entryId) => {
      const box = (e) => e.getBoundingClientRect();
      const inside = (r) => r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
      const card = document.querySelector('#lastride-dialog .rider-card');
      const buttons = [...document.querySelectorAll('#lastride-dialog button')].filter((b) => b.getClientRects().length);
      const element = document.getElementById(entryId);
      const entry = box(element);
      const overlaps = [...element.parentElement.children]
        .filter((e) => e !== element && e.getClientRects().length)
        .filter((e) => box(e).left < entry.right - 0.5 && box(e).right > entry.left + 0.5 && box(e).top < entry.bottom - 0.5 && box(e).bottom > entry.top + 0.5)
        .map((e) => e.textContent.trim());
      return {
        card: card ? inside(box(card)) : false,
        small: buttons.filter((b) => box(b).height < 43.5 || box(b).width < 43.5).map((b) => b.textContent.trim()),
        entry: inside(entry) && entry.height >= 43.5 && entry.width >= 43.5 && !!element.closest('.journey-foot'),
        overlaps,
      };
    }, ENTRY);

  // Une sortie de moins de deux minutes n'est pas gardée : elle commence dans le passé plutôt que d'être attendue.
  await backdateClock(page, 130);
  await click('connect-sim');
  await until(async () => (await text('state')) === 'Connecté', 10_000);
  await steps.mark('compte connecté, rien de sauvegardé', { chip: false, entry: false, saved: false });

  await goTo('#sortie');
  await until(async () => (await text('ride-toggle')) === RIDE_STOP, 10_000);
  // Quelques secondes roulées (avec leur position), l'horloge rendue, puis quelques secondes encore.
  await sleep(5000);
  await backdateClock(page, 0);
  await sleep(2000);
  await click('ride-toggle');
  await until(async () => server.posts >= 1, 60_000);
  await steps.mark('sortie arrêtée, serveur en panne : elle attend sur l’appareil', { pending: true, saved: false });
  await until(async () => (await text('ride-toggle')) === RIDE_START, 10_000);

  await page.evaluate(() => dispatchEvent(new Event('online')));
  // Le serveur la reçoit avant que la page ait lu sa réponse, et l'attente ne s'efface qu'ensuite.
  await steps.markWhen('réseau revenu : partie vers le compte', { saved: true, pending: false });
  const fit = Buffer.from(server.saved?.fit ?? '', 'base64');
  if (!(server.saved?.timerS >= 120) || fit.subarray(8, 12).toString() !== '.FIT') {
    steps.fail(`envoi : ${server.saved?.timerS} s, en-tête « ${fit.subarray(8, 12)} »`);
  }
  // La trace GPS : chaque seconde en plein océan, à quelques kilomètres du garage (34°05′ N, 30°15′ O).
  const { Decoder, Stream } = await import('@garmin/fitsdk');
  const records = fit.length ? (new Decoder(Stream.fromByteArray(Array.from(fit))).read().messages.recordMesgs ?? []) : [];
  const near = (semicircles, deg) => Math.abs((semicircles * 180) / 2 ** 31 - deg) < 0.1;
  // Les premières secondes pédalées avant que la sortie ne s'affiche n'ont pas de place : quelques-unes au plus.
  const placed = records.filter((r) => r.positionLat !== undefined);
  const astray = placed.filter((r) => !near(r.positionLat, 34 + 5 / 60) || !near(r.positionLong, -30.25)).length;
  if (!placed.length || records.length - placed.length > 5 || astray) {
    steps.fail(`trace GPS : ${placed.length} point(s) placés sur ${records.length}, dont ${astray} loin du garage`);
  }

  await page.evaluate(() => document.querySelector('#recap [data-r="finish"]')?.click());
  await goTo('#accueil');
  await until(offered, 10_000);
  await steps.mark('accueil : rien en haut, la sortie est dans l’ordinateur', { chip: false, entry: true });
  await openComputer(page);
  await screenshot(page, path.join(ROOT, '.e2e', `lastride-${activeProfile()?.name ?? 'defaut'}-ordinateur.png`));
  await click(ENTRY);
  await until(() => page.evaluate(() => !document.getElementById('lastride-fit')?.disabled), 10_000);
  await screenshot(page, path.join(ROOT, '.e2e', `lastride-${activeProfile()?.name ?? 'defaut'}.png`));
  const seen = await layout();
  if (!seen.card || !seen.entry || seen.small.length || seen.overlaps.length) steps.fail(`mise en page : ${JSON.stringify(seen)}`);
  const download = page.waitForEvent('download', { timeout: 15_000 }).then(
    (d) => d.suggestedFilename(),
    () => null,
  );
  await click('lastride-fit');
  const file = await download;
  if (!/^ma-moulinette-\d{8}-\d{4}\.fit$/.test(file ?? '')) steps.fail(`téléchargement : ${file}`);
  await click('lastride-close');

  // Un autre appareil : rien en mémoire, la sortie vient du compte.
  server.strava = true;
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await until(offered, 20_000);
  await steps.mark('appareil neuf : la sortie offerte, sans rien envoyer', { entry: true, pending: false, sends: 0 });
  await openComputer(page);
  await click(ENTRY);
  await until(() => page.evaluate(() => document.getElementById('lastride-sync')?.disabled === false), 10_000);
  await steps.mark('fenêtre ouverte : toujours rien d’envoyé', { sends: 0, notebook: 0 });
  const offer = await text('lastride-sync');
  if (offer !== 'Synchroniser\nStrava · intervals.icu') steps.fail(`bouton : ${JSON.stringify(offer)}`);
  const ready = await layout();
  if (!ready.card || ready.small.length) steps.fail(`mise en page, services reliés : ${JSON.stringify(ready)}`);
  await screenshot(page, path.join(ROOT, '.e2e', `lastride-${activeProfile()?.name ?? 'defaut'}-sync.png`));
  await click('lastride-sync');
  await until(async () => /Strava : envoyée · intervals\.icu : envoyée/.test((await text('lastride-status')) ?? ''), 15_000);
  await steps.mark('synchronisée d’un seul clic', { sends: 1, notebook: 1 });
  const [sent] = server.sends;
  if (sent?.externalId !== `mamoulinette-${server.saved.startMs}` || sent?.bytes !== fit.length) steps.fail(`renvoi : ${JSON.stringify(sent)}`);
  const [filed] = server.notebook;
  if (filed?.externalId !== sent?.externalId || filed?.bytes !== fit.length) steps.fail(`intervals.icu : ${JSON.stringify(filed)}`);
  await click('lastride-close');

  // L'ancien menu n'a pas d'ordinateur : la pastille y reste.
  await page.keyboard.press('Escape');
  await click('home-style-chip');
  await steps.mark('ancien menu : la pastille', { chip: true });
  await click(CHIP);
  await until(() => page.evaluate(() => !!document.getElementById('lastride-dialog')?.open), 10_000);
  await steps.mark('ancien menu : la fenêtre s’ouvre', { chip: true });
  if (!(await page.evaluate(() => document.getElementById('lastride-dialog')?.open))) steps.fail('ancien menu : pas de fenêtre');
  await click('lastride-close');
  await click('home-style-chip');

  server.user = null;
  server.calls = 0;
  await page.reload();
  await sleep(3000);
  await steps.mark('visiteur : rien', { chip: false, entry: false, pending: false });
  if (server.calls) steps.fail(`visiteur : ${server.calls} appel(s) à /api/last-ride`);

  // La panne simulée au premier envoi se lit dans la console : c'est la seule erreur attendue.
  const unexpected = errors.filter((e) => !/status of 503/.test(e));
  if (unexpected.length) steps.fail(`erreurs de la page : ${unexpected.join(' | ')}`);

  return { trace: { errors: unexpected, steps: steps.list }, failures: steps.failures };
};
