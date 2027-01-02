'use strict';
// Déménagement vers mamoulinette.com (worker/front-door.ts) : un visiteur qui a l'application hors ligne sur l'ancienne
// adresse ne doit pas y rester. Deux serveurs sur deux ports, donc deux origines : « ancienne » et « nouvelle ».
// L'ancienne sert d'abord le vrai service worker (tools/offline/sw.js), puis, après la bascule, le script de départ à
// /sw.js et une redirection 302 pour tout le reste, /api/ excepté, comme le Worker. Il ignore le serveur de dev.
//   fermeture : après la bascule, F5 (premier lancement) sert encore l'ancienne page sans recharger d'elle-même ; onglet
//               fermé puis rouvert (deuxième lancement), on est sur la nouvelle adresse, chemin, paramètres et #ancre
//               gardés ; il ne reste ni service worker ni cache de l'application sur l'ancienne ;
//   bouton    : la page demande à la version qui attend de prendre la main et recharge UNE fois, comme le bouton
//               « Mettre à jour » (src/app/app-updater.ts) ;
//   connecté  : avec une session à l'ancienne adresse, deux redirections (ticket puis `/api/auth/move`) mènent à la
//               nouvelle, session ouverte, chemin, paramètres et #ancre gardés (src/server/accounts.ts).
// Le serveur « ancien » imite les règles de worker/front-door.ts, que ses tests unitaires vérifient.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { ROOT, sleep, openPage, Steps } = require('../lib.cjs');

const PATH = '/?renderer=webgl2#accueil';
/** La page de l'ancienne adresse : elle enregistre le service worker et cherche une version, comme l'application. */
const OLD_PAGE = `<!doctype html><meta charset="utf-8"><title>ancienne</title><h1>ancienne adresse</h1>
<script>navigator.serviceWorker.register('/sw.js').then((r) => r.update()).catch(() => {});</script>`;

/** Écoute sans adresse, pour que `localhost` se résolve comme le navigateur le veut (voir startServer dans lib.cjs). */
function listen(handler, host = 'localhost') {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, () => resolve({ server, origin: `http://${host}:${server.address().port}` }));
  });
}

function send(res, type, body) {
  res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
  res.end(body);
}

/** Attend qu'une condition évaluée dans la page devienne vraie ; la page peut se recharger entre deux essais. */
async function until(page, fn, ms = 30_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (await page.evaluate(fn)) return true;
    } catch {
      // page en cours de rechargement
    }
    await sleep(250);
  }
  return false;
}

module.exports = async function demenagement({ browser }) {
  const { DEPARTURE_WORKER } = await import(pathToFileURL(path.join(ROOT, 'tools/offline/departure.mjs')).href);
  const oldWorker = `const VERSION = "e2e";\nconst PRECACHE = ["/"];\nconst LANGUAGES = {};\n${fs.readFileSync(path.join(ROOT, 'tools/offline/sw.js'), 'utf8')}`;
  const state = { moved: false };
  // Un autre nom d'hôte, pas seulement un autre port : les cookies ignorent le port, et les deux domaines n'en partagent pas.
  const next = await listen((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/auth/move') {
      // Sans `Secure` : le serveur d'essai est en http.
      res.writeHead(302, { location: url.searchParams.get('to'), 'set-cookie': 'mm_session=nouvelle; Path=/; HttpOnly; SameSite=Lax' });
      return res.end();
    }
    const signedIn = /mm_session=nouvelle/.test(req.headers.cookie ?? '');
    send(res, 'text/html', `<!doctype html><meta charset="utf-8"><h1>nouvelle adresse</h1><p id="compte">${signedIn ? 'connecté' : 'déconnecté'}</p>`);
  }, '127.0.0.1');
  const old = await listen((req, res) => {
    const p = req.url.split('?')[0];
    if (p === '/sw.js') return send(res, 'text/javascript', state.moved ? DEPARTURE_WORKER : oldWorker);
    if (p.startsWith('/api/')) return send(res, 'text/html', '<p>api</p>');
    if (!state.moved) return send(res, 'text/html', OLD_PAGE);
    const signedIn = /mm_session=ancienne/.test(req.headers.cookie ?? '');
    res.writeHead(302, { location: signedIn ? `${next.origin}/api/auth/move?to=${encodeURIComponent(req.url)}` : next.origin + req.url });
    res.end();
  });
  const expected = next.origin + PATH;
  const failures = [];
  const trace = {};
  try {
    for (const way of ['fermeture', 'bouton']) {
      state.moved = false;
      const { page, errors } = await openPage(browser, {}, `${old.origin}/`);
      const context = page.context();
      const steps = new Steps(async (label) => ({ label, url: page.url() }));
      const tag = (s) => `${way} : ${s}`;
      if (!(await until(page, () => !!navigator.serviceWorker.controller))) steps.fail(tag('le service worker de l’ancienne adresse ne prend pas la main'));

      // La bascule : la page rechargée vient encore du cache, la version de départ s'installe et attend.
      state.moved = true;
      await page.reload({ waitUntil: 'load' });
      await page.evaluate(() => (window.__sansRechargement = true));
      if (!(await until(page, async () => !!(await navigator.serviceWorker.getRegistration())?.waiting))) steps.fail(tag('le script de départ ne s’installe pas en attente'));
      await sleep(1000);
      if (!(await page.evaluate(() => window.__sansRechargement === true))) steps.fail(tag('la page s’est rechargée d’elle-même'));
      await steps.mark(tag('après la bascule : toujours l’ancienne adresse'), { url: (u) => u.startsWith(old.origin) });

      let arrived = '';
      if (way === 'fermeture') {
        await page.close();
        // La version en attente s'active une fois le dernier onglet fermé.
        await sleep(3000);
        const again = await context.newPage();
        await again.goto(old.origin + PATH, { waitUntil: 'load' });
        arrived = again.url();
        await again.close();
      } else {
        await page.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration();
          const taken = new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
          reg.waiting.postMessage('skip-waiting');
          await Promise.race([taken, new Promise((resolve) => setTimeout(resolve, 3000))]);
          history.replaceState(null, '', '/?renderer=webgl2#accueil');
        });
        await page.reload({ waitUntil: 'load' });
        arrived = page.url();
      }
      if (arrived !== expected) steps.fail(tag(`au deuxième lancement, ${arrived} au lieu de ${expected}`));

      // Sur l'ancienne origine (une adresse qui n'est pas redirigée) : plus rien de l'application.
      const check = await context.newPage();
      await check.goto(`${old.origin}/api/ping`, { waitUntil: 'load' });
      const clean = await until(check, async () => {
        const registrations = await navigator.serviceWorker.getRegistrations();
        const names = await caches.keys();
        return registrations.length === 0 && !names.some((n) => n.startsWith('ma-moulinette-app-'));
      });
      if (!clean) steps.fail(tag('il reste un service worker ou un cache de l’application sur l’ancienne adresse'));
      if (errors.length) steps.fail(tag(`erreurs de la page : ${errors.join(' | ')}`));

      failures.push(...steps.failures);
      trace[way] = { steps: steps.list, arrived };
      await context.close();
    }

    // Un cycliste connecté, sans application hors ligne : la session suit à travers les deux redirections.
    state.moved = true;
    const { page, errors } = await openPage(browser, {}, `${old.origin}/api/ping`);
    // `openPage` répond lui-même à tout `/api/` : WebKit lui présente aussi la redirection vers l'autre domaine, qui
    // n'atteindrait alors jamais le serveur « nouveau ».
    await page.unroute('**/api/**');
    await page.context().addCookies([{ name: 'mm_session', value: 'ancienne', url: old.origin }]);
    await page.goto(old.origin + PATH, { waitUntil: 'load' });
    const account = await page.evaluate(() => document.querySelector('#compte')?.textContent ?? `une autre page (${document.body.textContent.slice(0, 80)})`);
    if (page.url() !== expected) failures.push(`connecté : ${page.url()} au lieu de ${expected}`);
    if (account !== 'connecté') failures.push(`connecté : arrivé ${account} sur la nouvelle adresse`);
    if (errors.length) failures.push(`connecté : erreurs de la page : ${errors.join(' | ')}`);
    trace.connecte = { arrived: page.url(), account };
    await page.context().close();
  } finally {
    old.server.close();
    next.server.close();
  }
  return { trace, failures };
};
