'use strict';
// Zones cardiaques (garage, affiche du cardio) : la fenêtre (chargée à la première ouverture) importe d'intervals.icu, après
// l'autorisation demandée dans une fenêtre à part, puis de Strava ; elle montre les zones par sport, les garde après un
// rechargement et sait les effacer. Celles de Strava sont relues au lancement, ou effacées au bout de 7 jours. Elle tient sur l'écran de chaque appareil. Le serveur est simulé à la main : sa
// fidélité au vrai Worker est celle de src/server/intervals.test.ts et du relais Strava.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

module.exports = async function hrzones({ browser, url }) {
  const { page, errors: pageErrors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const profile = activeProfile()?.name ?? 'desktop';
  const server = { scope: false, strava: true };
  const json = (route, status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  await page.context().route('**/api/integrations/intervals/login', (route) => {
    server.scope = true;
    return route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><script>window.opener&&window.opener.postMessage('intervals-connected',location.origin);setTimeout(()=>window.close(),300)</script>` });
  });
  await page.route('**/api/integrations/intervals/zones', (route) =>
    server.scope ? json(route, 200, { zones: { bike: [130, 145, 160, 172], run: [142, 156, 170, 182] } }) : json(route, 403, { error: 'scope_missing' }));
  await page.route('**/api/strava/zones', (route) =>
    server.strava ? json(route, 200, { zones: { bike: [120, 150], run: [120, 150] } }) : json(route, 403, { error: 'not_connected' }));

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const d = document.getElementById('hr-zones-dialog');
      const q = (k) => d?.querySelector(`[data-z="${k}"]`);
      const card = d?.querySelector('form')?.getBoundingClientRect();
      return {
        label,
        open: d?.open ?? false,
        source: q('source')?.textContent ?? null,
        status: q('status')?.textContent ?? null,
        authorize: q('authorize') ? !q('authorize').hidden : false,
        rows: [...(d?.querySelectorAll('tr') ?? [])].map((tr) => [...tr.children].map((c) => c.textContent).join('|')),
        fits: !card || (card.top >= 0 && card.bottom <= innerHeight + 1 && card.right <= innerWidth + 1 && d.querySelector('form').scrollHeight <= d.querySelector('form').clientHeight + 1),
      };
    }, label),
  );
  const open = async () => {
    await page.evaluate(() => (location.hash = '#appareils'));
    await sleep(500);
    await page.evaluate(() => document.getElementById('hr-zones')?.click());
    await page.waitForSelector('#hr-zones-dialog[open]', { timeout: 20_000 });
  };
  const click = (selector) => page.click(`#hr-zones-dialog ${selector}`);

  await sleep(1500);
  await open();
  await steps.mark('fenêtre sans zones', { open: true, source: 'Aucune pour l’instant', rows: (r) => r.length === 0, fits: true });
  await click('[data-source="intervals"]');
  await sleep(600);
  await steps.mark('intervals.icu demande l’autorisation', { authorize: true, status: /autoriser la lecture/ });
  await click('[data-z="authorize"]');
  await page.waitForFunction(() => document.querySelectorAll('#hr-zones-dialog tr').length > 0, null, { timeout: 15_000 });
  await steps.mark('zones d’intervals.icu, par sport', {
    source: 'Importées d’intervals.icu',
    rows: (r) => r.length === 3 && r[1] === 'Course|≤ 142|143–156|157–170|171–182|> 182' && r[2].startsWith('Vélo|≤ 130'),
    fits: true,
  });
  await screenshot(page, path.join(ROOT, '.e2e', `hrzones-${profile}.png`));

  await page.reload({ waitUntil: 'load', timeout: 30_000 });
  await sleep(1500);
  await open();
  await steps.mark('zones gardées après rechargement', { source: 'Importées d’intervals.icu', rows: (r) => r.length === 3 });
  await click('[data-source="strava"]');
  await sleep(600);
  await steps.mark('zones de Strava : un seul jeu', { source: 'Importées de Strava', status: /un jeu de zones/, fits: true });
  await click('[data-z="clear"]');
  await steps.mark('effacées', { source: 'Aucune pour l’instant', rows: (r) => r.length === 0 });

  // Venues de Strava, lues il y a `days` jours : relues au lancement, effacées après 7 jours sans pouvoir l'être.
  const reopenWithStravaZones = async (days) => {
    await page.evaluate((days) => localStorage.setItem('mamoulinette.hrZones', JSON.stringify({ source: 'strava', bike: [100, 130], run: [100, 130], strava: { readAt: Date.now() - days * 86_400_000, sports: ['bike', 'run'] } })), days);
    await page.reload({ waitUntil: 'load', timeout: 30_000 });
    await sleep(2500);
    await open();
  };
  await reopenWithStravaZones(2);
  await steps.mark('zones de Strava relues après un jour', { source: 'Importées de Strava', rows: (r) => r.length === 3 && r[2].startsWith('Vélo|≤ 120') });
  server.strava = false;
  await reopenWithStravaZones(8);
  await steps.mark('zones de Strava effacées après 7 jours sans relecture', { source: 'Aucune pour l’instant', rows: (r) => r.length === 0 });

  const errors = pageErrors.filter((e) => !/403/.test(e));
  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list }, failures };
};
