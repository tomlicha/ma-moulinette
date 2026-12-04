'use strict';
// Carnet des sorties (docs/design/carnet.md), compte et serveur simulés, trainer simulé : la sortie s'écrit sur l'appareil
// pendant qu'on roule, part vers le compte à l'arrêt, et reste après un rechargement sans être renvoyée.
const { openPage, sleep, Steps } = require('../lib.cjs');

const RIDE_START = 'Démarrer la sortie';
const RIDE_STOP = 'Arrêter la sortie';

module.exports = async function ridelog({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);

  const uploads = [];
  const user = { id: 'u1', displayName: 'Tom', nameConfirmed: true };
  await page.route(
    (u) => u.pathname.startsWith('/api/'),
    (route) => {
      const path = new URL(route.request().url()).pathname;
      const body = () => JSON.parse(route.request().postData() || '{}');
      const json = (data) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
      if (path === '/api/auth/me') return json({ user, methods: { strava: true, dev: false } });
      if (path === '/api/sync') return json({ rev: 0, more: false, items: [], rejected: [] });
      if (path === '/api/rides') {
        const { since, rides } = body();
        uploads.push(...rides);
        return json({ rev: since + rides.length, more: false, rides: [], rejected: [] });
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
  async function until(check, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await check()) return true;
      await sleep(250);
    }
    return false;
  }
  const book = () =>
    page.evaluate(() => {
      const index = JSON.parse(localStorage.getItem('mamoulinette.rides') ?? '{"ids":[],"dirty":[]}');
      return { owner: index.owner ?? null, dirty: index.dirty.length, rides: index.ids.map((id) => JSON.parse(localStorage.getItem(`mamoulinette.ride.${id}`))) };
    });

  const steps = new Steps(async (label) => {
    const { owner, dirty, rides } = await book();
    const r = rides[0];
    return {
      label,
      ride: await text('ride-toggle'),
      owner,
      dirty,
      count: rides.length,
      simulated: r?.simulated ?? null,
      enough: r ? r.movingS >= 30 && r.pedalingS >= 30 && r.distanceM > 0 && r.workKj > 0 && r.load > 0 : null,
      // La trace comparée d'une version à l'autre ne garde que ce qui ne dépend pas de l'horloge.
      course: r?.courseId ?? null,
    };
  });

  await click('connect-sim');
  await until(async () => (await text('state')) === 'Connecté', 10_000);
  await steps.mark('compte connecté, carnet vide', { count: 0, ride: RIDE_START });

  await page.evaluate(() => (location.hash = '#sortie'));
  await until(async () => (await text('ride-toggle')) === RIDE_STOP, 10_000);
  // Première écriture en route, au bout de 30 s comptées (davantage sur un runner qui peine à dessiner).
  await until(async () => (await book()).rides.length > 0, 180_000);
  await steps.mark('sortie écrite en route', { ride: RIDE_STOP, count: 1, owner: 'u1', simulated: true, enough: true });

  const sentBefore = uploads.length;
  await click('ride-toggle');
  await until(async () => uploads.length > sentBefore && (await book()).dirty === 0, 30_000);
  await steps.mark('sortie arrêtée, partie vers le compte', { ride: RIDE_START, count: 1, dirty: 0 });
  const [kept] = (await book()).rides;
  const sent = uploads.at(-1);
  if (!sent || !kept || sent.id !== kept.id || sent.movingS !== kept.movingS) {
    steps.fail(`envoi : ${JSON.stringify(sent && { id: sent.id, movingS: sent.movingS })}, carnet ${JSON.stringify(kept && { id: kept.id, movingS: kept.movingS })}`);
  }

  const total = uploads.length;
  await page.reload();
  await sleep(3000);
  await steps.mark('après rechargement', { count: 1, dirty: 0, owner: 'u1' });
  if (uploads.length !== total) steps.fail(`après rechargement : ${uploads.length - total} sortie(s) renvoyée(s), attendu aucune`);
  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);

  return { trace: { errors, steps: steps.list }, failures: steps.failures };
};
