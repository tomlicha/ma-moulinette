'use strict';
// Changement de version de l'application : l'invitation en grand (src/app/update-invite.ts) et la pastille « Mettre à jour »
// de l'accueil (src/app/app-updater.ts).
// Le serveur de dev n'a pas de service worker : ce scénario construit l'application (vite build, une fois par exécution),
// la sert lui-même en deux versions (la seconde ne diffère que par l'empreinte de sw.js, donc par son cache) et pilote le
// vrai service worker du navigateur. Il ignore l'adresse du serveur de dev.
//   1. première version installée et active : pas de pastille ;
//   2. la seconde est publiée, F5 : elle s'installe et attend ; l'invitation s'ouvre (sans défilement, plein écran sur
//      téléphone couché), l'ancienne version garde la main (c'est le défaut qu'elle corrige : F5 ne suffit pas) ;
//      « Plus tard » la ferme pour de bon, la pastille reste : cibles de 44 px, dans l'écran, absente de l'écran Appareils ;
//      l'invitation liste les nouveautés de la seconde version (nouveautes.json, lu sur le réseau) ;
//   3. un toucher (pastille en mode « douce », bouton de l'invitation après un autre F5 en mode « repli ») : la page se
//      recharge sur la seconde version, sans réseau (cache), l'ancien cache est supprimé ;
//   4. repli : la même mise à jour avec un service worker en attente qui ne répond pas à la demande : au bout de 3 s,
//      tout est purgé et la page se recharge depuis le réseau, sur la seconde version ;
//   5. une version sans nouveauté à annoncer : l'invitation garde l'habillage de la carte, sans défiler.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { ROOT, sleep, openPage, Steps } = require('../lib.cjs');

const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg' };

// Après toute entrée du catalogue : le jour de l'essai (le plafond de 60 jours s'applique), suffixe en fin d'alphabet.
const NEWS_ID = `${new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)}-zzzz-essai`;
const NEWS_TITLE = 'Nouveauté d’essai';

/** Construit l'application une fois, puis en fait deux versions : v2 = v1 avec une autre empreinte dans sw.js. */
let built;
function buildVersions() {
  built ??= (() => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'moulinette-update-'));
    const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    const r = spawnSync(process.execPath, [vite, 'build', '--outDir', path.join(root, 'v1'), '--emptyOutDir'], { cwd: ROOT, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`vite build a échoué : ${r.stderr || r.stdout}`);
    fs.cpSync(path.join(root, 'v1'), path.join(root, 'v2'), { recursive: true });
    const sw = path.join(root, 'v2', 'sw.js');
    const source = fs.readFileSync(sw, 'utf8');
    if (!/^const VERSION = "[^"]+";/.test(source)) throw new Error('sw.js : forme inattendue');
    fs.writeFileSync(sw, source.replace(/^const VERSION = "[^"]+";/, 'const VERSION = "essai-v2";'));
    // v3 : une autre version, sans rien de neuf à annoncer.
    fs.cpSync(path.join(root, 'v2'), path.join(root, 'v3'), { recursive: true });
    // La seconde version publie une nouveauté de plus, datée du jour : l'invitation de la première doit l'annoncer.
    const news = path.join(root, 'v2', 'nouveautes.json');
    const entries = JSON.parse(fs.readFileSync(news, 'utf8'));
    entries.push({ id: NEWS_ID, kind: 'new', title: NEWS_TITLE, text: 'Une phrase assez longue pour tenir sur deux lignes et vérifier que rien ne déborde de l’écran.', icon: 'map', featured: true });
    fs.writeFileSync(news, JSON.stringify(entries));
    return root;
  })();
  return built;
}

/** Sert `v1` ou `v2` selon `state.current`, comme Cloudflare : sw.js sans cache, le reste (page, assets) revalidé. Compte les requêtes sur /assets/. */
function serve(root, state) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const p = decodeURIComponent(req.url.split('?')[0]);
      if (p.startsWith('/api/')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ user: null, methods: { strava: true, dev: false } }));
      }
      if (p.startsWith('/assets/')) state.assetRequests++;
      let file = path.join(root, state.current, p === '/' ? 'index.html' : p);
      if (!file.startsWith(path.join(root, state.current)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, state.current, 'index.html');
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
      fs.createReadStream(file).pipe(res);
    });
    // Sans adresse : le serveur écoute en IPv4 et en IPv6, `localhost` s'y résout comme le navigateur le veut (voir startServer dans lib.cjs).
    server.listen(0, () => resolve({ server, url: `http://localhost:${server.address().port}/` }));
  });
}

/**
 * Le temps laissé à la page pour démarrer ou réagir. Sans carte graphique, le garage 3D la fige longtemps à chaque lancement :
 * sur un runner iPad occupé à 98 %, ni la pastille ni l'invitation n'étaient là au bout de 50 s. L'attente rend la main dès que
 * la condition est vraie.
 */
const PAGE_MS = 120_000;

/** Attend qu'une condition évaluée dans la page devienne vraie (sans lever d'erreur si la page se recharge entre deux essais). */
async function until(page, fn, arg, ms = PAGE_MS) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (await page.evaluate(fn, arg)) return true;
    } catch {
      // page en cours de rechargement
    }
    await sleep(250);
  }
  return false;
}

/**
 * Note, dans la page rechargée, ce que le service worker annonce et quand : l'invitation a manqué sur un iPad puis un iPhone
 * chargés à bloc, avec une version pourtant en attente, sans qu'on sache si l'application avait pu l'entendre. Posé avant
 * l'application, il écoute comme elle (src/infra/offline/service-worker-port.ts) sans rien changer.
 */
function traceServiceWorker() {
  const container = navigator.serviceWorker;
  if (!container) return;
  const log = (window.__sw = []);
  const say = (what) => log.push(`${Math.round(performance.now())} ms ${what}`);
  say(`début, contrôleur ${!!container.controller}`);
  const register = container.register.bind(container);
  container.register = (...args) => {
    say('register');
    return register(...args).then((reg) => {
      const now = () => `installing=${reg.installing?.state} waiting=${reg.waiting?.state} contrôleur=${!!container.controller}`;
      say(`inscrit : ${now()}`);
      window.__reg = reg; // l'objet que l'application a en main
      const followed = new WeakSet();
      const follow = () => {
        const worker = reg.installing;
        if (!worker || followed.has(worker)) return;
        followed.add(worker);
        worker.addEventListener('statechange', () => say(`statechange ${worker.state} : ${now()}`));
      };
      reg.addEventListener('updatefound', () => {
        say(`updatefound : ${now()}`);
        follow();
      });
      follow();
      return reg;
    });
  };
}

/**
 * Ce que la page sait quand l'invitation manque. `chip` dit si l'application a entendu la version qui attend, `blocking` ce
 * qui l'empêcherait de l'interrompre ; `sw`, avant la longue liste des fichiers, ce que le service worker a annoncé.
 */
async function pageState() {
  const dialog = document.getElementById('update-invite');
  const reg = await navigator.serviceWorker.getRegistration();
  const blocking = [...document.querySelectorAll('dialog[open], #rotate-hint:not([hidden]), #install-hint:not([hidden])')].map((el) => el.id);
  const sheets = [...document.querySelectorAll('link[rel=stylesheet], link[rel=modulepreload]')].map((l) => `${l.getAttribute('href')}${l.rel === 'stylesheet' && !l.sheet ? ' (non chargée)' : ''}`);
  const urls = [];
  for (const name of await caches.keys()) urls.push(...(await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname));
  const chunk = urls.find((u) => /\/update-invite-[^/]+\.js$/.test(u));
  const imported = chunk ? await import(chunk).then(() => 'importé', (e) => String(e)) : 'absent du cache';
  return { dialog: dialog.innerHTML.length, open: dialog.open, hash: location.hash, waiting: !!reg?.waiting, chip: !document.getElementById('home-update-chip').hidden, blocking, sw: window.__sw, atStart: window.__reg && { same: window.__reg === reg, waiting: !!window.__reg.waiting, installing: !!window.__reg.installing }, chunk, imported, sheets };
}

module.exports = async function update({ browser }) {
  const root = buildVersions();
  const state = { current: 'v1', assetRequests: 0 };
  const { server, url } = await serve(root, state);
  const failures = [];
  const trace = {};
  try {
    for (const mode of ['douce', 'repli']) {
      const { page, errors } = await openPage(browser, {}, url);
      const snapshot = (label) =>
        page.evaluate(async (label) => {
          const chip = document.getElementById('home-update-chip');
          const box = chip.getBoundingClientRect();
          const shown = !chip.hidden && getComputedStyle(chip).display !== 'none' && box.width > 0;
          const reg = await navigator.serviceWorker.getRegistration();
          const dialog = document.getElementById('update-invite');
          // L'entrée de la carte part à 80 % de sa taille : on mesure une fois posée (les animations en boucle, elles, ne finissent pas).
          await Promise.allSettled(dialog.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => a.finished));
          const cardEl = dialog.querySelector('.wn-card');
          const card = cardEl?.getBoundingClientRect();
          const buttons = [...dialog.querySelectorAll('button:not([hidden])')].map((b) => b.getBoundingClientRect());
          return {
            label,
            inviteOpen: dialog.open,
            inviteNews: [...dialog.querySelectorAll('.wn-hero-title, .wn-also b')].map((b) => b.textContent),
            newsCardOpen: !!document.getElementById('whatsnew-card').open,
            announced: localStorage.getItem('mamoulinette.whatsnew.announced'),
            inviteScrolls: dialog.open ? [dialog, cardEl].some((el) => el.scrollHeight > el.clientHeight + 1) : null,
            inviteFull: card ? card.width >= innerWidth - 1 && card.height >= innerHeight - 1 : null,
            phone: matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches,
            inviteButtons: dialog.open
              ? buttons.every((b) => b.height >= 44 && b.width >= 44 && b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight)
              : null,
            chipShown: shown,
            chipLabel: chip.querySelector('.update-label')?.textContent ?? null,
            chipAria: chip.getAttribute('aria-label'),
            chipDisabled: chip.disabled,
            chipSize: shown ? [Math.round(box.width), Math.round(box.height)] : null,
            chipInside: shown ? box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight : null,
            caches: (await caches.keys()).filter((k) => k.startsWith('ma-moulinette-app-')).sort(),
            hasActive: !!reg?.active,
            hasWaiting: !!reg?.waiting,
            controlled: !!navigator.serviceWorker.controller,
          };
        }, label);
      const steps = new Steps(snapshot);
      const tag = (s) => `${mode} : ${s}`;

      // 1. première version
      await until(page, () => !!navigator.serviceWorker.controller);
      const first = await steps.mark(tag('première version installée'), {
        chipShown: false,
        controlled: true,
        caches: (c) => c.length === 1,
      });
      const v1Cache = first.caches[0];

      // 2. la seconde est publiée, F5
      await page.addInitScript(traceServiceWorker);
      state.current = 'v2';
      await page.reload({ waitUntil: 'load' });
      const waiting = await until(page, async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);
      if (!waiting) steps.fail(tag('la seconde version ne s’installe pas en attente après F5'));
      await until(page, () => {
        const c = document.getElementById('home-update-chip');
        return !c.hidden;
      });
      await until(page, () => document.getElementById('update-invite').open);
      await steps.mark(tag('après F5 : l’invitation s’ouvre, l’ancienne version garde la main'), (s) => {
        if (!s.inviteOpen) return 'l’invitation à mettre à jour ne s’ouvre pas';
        if (s.inviteNews[0] !== NEWS_TITLE) return `nouveautés de l’invitation : ${JSON.stringify(s.inviteNews)}`;
        if (s.inviteScrolls) return 'l’invitation défile';
        if (!s.inviteButtons) return 'un bouton de l’invitation fait moins de 44 px ou déborde de l’écran';
        if (s.phone && !s.inviteFull) return 'sur téléphone couché, l’invitation n’est pas en plein écran';
        if (!s.chipShown) return 'la pastille « Mettre à jour » n’apparaît pas';
        if (s.chipLabel !== 'Mettre à jour') return `libellé : ${JSON.stringify(s.chipLabel)}`;
        if (!/Nouvelle version disponible/.test(s.chipAria)) return `aria-label : ${JSON.stringify(s.chipAria)}`;
        if (!s.hasActive || !s.hasWaiting) return `active=${s.hasActive}, waiting=${s.hasWaiting} : F5 n’a pas laissé l’ancienne version active avec la nouvelle en attente`;
        if (s.caches.length !== 2 || !s.caches.includes(v1Cache)) return `caches : ${s.caches}`;
        if (s.chipSize[0] < 44 || s.chipSize[1] < 44) return `cible de ${s.chipSize.join(' × ')} px (44 px minimum)`;
        if (!s.chipInside) return 'la pastille déborde de l’écran';
        return undefined;
      });

      // Sans bouton, le clic ne dirait que « introuvable » : on rend ce que la page sait, avec ses erreurs.
      const later = page.locator('#update-invite button', { hasText: 'Plus tard' });
      if (!(await later.count())) {
        const state = await page.evaluate(pageState);
        steps.fail(tag(`pas de bouton « Plus tard » : ${JSON.stringify(state)} ; erreurs : ${errors.join(' | ') || 'aucune'}`));
        failures.push(...steps.failures);
        trace[mode] = { steps: steps.list };
        await page.context().close();
        break;
      }
      await later.click();
      await sleep(400);
      await steps.mark(tag('« Plus tard » : l’invitation se ferme, la pastille reste'), { inviteOpen: false, chipShown: true });

      // Pas sur les écrans qui n'ont pas les pastilles de l'accueil (jamais pendant une sortie).
      await page.evaluate(() => (location.hash = '#appareils'));
      await sleep(400);
      const away = await snapshot('écran Appareils');
      steps.list.push(away);
      if (away.chipShown) steps.fail(tag('la pastille est visible sur l’écran Appareils'));
      await page.evaluate(() => (location.hash = '#accueil'));
      await sleep(400);
      await steps.mark(tag('retour à l’accueil : l’invitation ne revient pas'), { inviteOpen: false, chipShown: true });

      if (mode === 'repli') {
        // Un nouveau lancement la remontre : le changement part cette fois de son gros bouton.
        await page.reload({ waitUntil: 'load' });
        await until(page, () => document.getElementById('update-invite').open);
        await steps.mark(tag('au lancement suivant : l’invitation revient'), { inviteOpen: true });
        // Le service worker en attente ne répond plus à la demande d'activation : seule la purge peut aboutir.
        await page.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration();
          Object.defineProperty(reg.waiting, 'postMessage', { value: () => {} });
        });
      }

      // 3. un toucher
      await page.evaluate(() => (window.__avantMiseAJour = true));
      state.assetRequests = 0;
      const t0 = Date.now();
      await page.locator(mode === 'repli' ? '#update-invite [data-u="go"]' : '#home-update-chip').click({ force: mode === 'repli' });
      const reloaded = await until(page, () => window.__avantMiseAJour === undefined && document.readyState === 'complete');
      const took = Date.now() - t0;
      if (!reloaded) steps.fail(tag('la page ne se recharge pas après le toucher'));
      // La page rechargée doit être contrôlée par la seconde version : son cache est le seul qui reste.
      await until(page, async () => (await caches.keys()).filter((k) => k.startsWith('ma-moulinette-app-')).length === 1 && !!navigator.serviceWorker.controller);
      const after = await steps.mark(tag('après le toucher : seconde version seule'), (s) => {
        if (!s.controlled) return 'la page n’est pas contrôlée';
        if (s.caches.length !== 1 || s.caches[0] === v1Cache || !s.caches[0].endsWith('essai-v2')) return `caches : ${s.caches}`;
        if (s.chipShown) return 'la pastille est encore là';
        if (s.inviteOpen) return 'l’invitation est encore ouverte';
        // Bouton de l'invitation : les nouveautés y ont été présentées, la carte ne les répète pas.
        if (mode === 'repli' && (s.announced !== NEWS_ID || s.newsCardOpen)) return `repère ${s.announced}, carte ${s.newsCardOpen}`;
        if (s.hasWaiting) return 'une version attend encore';
        return undefined;
      });
      if (mode === 'douce') {
        // Activation douce : la page vient du cache de la seconde version, sans retélécharger l'application (le temps, lui, dépend de l'appareil émulé : non vérifié).
        if (state.assetRequests !== 0) steps.fail(tag(`${state.assetRequests} requête(s) sur /assets/ : le rechargement n’est pas venu du cache`));
      } else {
        // Repli : worker et caches purgés, l'application revient du réseau.
        if (state.assetRequests === 0) steps.fail(tag('aucune requête sur /assets/ : la purge n’a pas eu lieu'));
      }
      const home = await page.evaluate(() => !!document.querySelector('[data-view="accueil"]:not([hidden])'));
      if (!home) steps.fail(tag('l’accueil ne s’affiche pas après la mise à jour'));
      if (errors.length) steps.fail(tag(`erreurs de la page : ${errors.join(' | ')}`));

      failures.push(...steps.failures);
      trace[mode] = { steps: steps.list, requestsAfterTap: state.assetRequests, tookMs: took, finalCache: after.caches };
      await page.context().close();
      state.current = 'v1';
    }

    // 5. rien à annoncer : même carte, le message général à la place du héros.
    state.current = 'v1';
    const { page, errors } = await openPage(browser, {}, url);
    await until(page, () => !!navigator.serviceWorker.controller);
    await page.addInitScript(traceServiceWorker);
    state.current = 'v3';
    await page.reload({ waitUntil: 'load' });
    if (!(await until(page, () => document.getElementById('update-invite').open))) failures.push(`sans nouveauté : l’invitation ne s’ouvre pas : ${JSON.stringify(await page.evaluate(pageState))}`);
    else {
      const plain = await page.evaluate(async () => {
        const dialog = document.getElementById('update-invite');
        await Promise.allSettled(dialog.getAnimations({ subtree: true }).map((a) => a.finished));
        const card = dialog.querySelector('.wn-card');
        const box = card.getBoundingClientRect();
        return {
          title: dialog.querySelector('.wn-hero-title')?.textContent,
          scrolls: [dialog, card].some((el) => el.scrollHeight > el.clientHeight + 1),
          full: box.width >= innerWidth - 1 && box.height >= innerHeight - 1,
          phone: matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches,
          buttons: [...dialog.querySelectorAll('button:not([hidden])')]
            .map((b) => b.getBoundingClientRect())
            .every((b) => b.height >= 44 && b.width >= 44 && b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight),
        };
      });
      trace.sansNouveaute = plain;
      if (plain.title !== 'Prête en quelques secondes') failures.push(`sans nouveauté : titre ${JSON.stringify(plain.title)}`);
      if (plain.scrolls) failures.push('sans nouveauté : l’invitation défile');
      if (!plain.buttons) failures.push('sans nouveauté : un bouton fait moins de 44 px ou déborde');
      if (plain.phone && !plain.full) failures.push('sans nouveauté : pas en plein écran sur téléphone couché');
    }
    if (errors.length) failures.push(`sans nouveauté : erreurs de la page : ${errors.join(' | ')}`);
    await page.context().close();
  } finally {
    server.close();
  }
  return { trace, failures };
};
