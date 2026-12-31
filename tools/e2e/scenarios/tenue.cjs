'use strict';
// Ce que les autres voient (docs/design/salle.md, « Tenue et activité ») : compte connecté, salle simulée. Deux amis, Léa à
// vélo en maillot corail et Marc à pied en combinaison, Zoé arrêtée, et deux inconnus, Paul à vélo et Nina à pied, plus loin
// que Marc. Derrière la porte du garage : la forme et l'activité des amis ; sur la route : leur tenue à leur nom, Marc à
// pied, sa combinaison vraiment à l'écran, Nina au modèle allégé (au-delà des trois plus proches), l'activité sous les
// noms, Zoé rangée sans place dans l'encart ; la page, elle, reste visible à l'arrêt et annonce son sport et son activité.
// La salle donne puis reprend les maillots des records : Léa et Paul, qui ont choisi de le porter, l'enfilent ; Zoé garde sa tenue. Entre les deux, Marc quitte la salle (il n'est plus dehors, ni
// redessiné à vélo) puis revient, liste de la porte fermée. Captures dans `.e2e/tenue-<profil>-*.png`.
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, sleep, Steps, newContext, watchErrors, waitForRender, screenshot, activeProfile } = require('../lib.cjs');

const USER = { id: 'u1', displayName: 'Tom L.', nameConfirmed: true };
const METHODS = { strava: true, dev: false };
const CORAIL = 0xff6b5a;
const LOOKS = {
  2: { sport: 'bike', outfit: { jersey: 'jersey-corail', 'record-choice': 'on' }, activity: 'free' },
  3: { sport: 'run', outfit: { jersey: 'combinaison-france' }, activity: 'run' },
  4: { sport: 'bike', outfit: {}, activity: 'idle' },
  5: { sport: 'bike', outfit: { 'record-choice': 'on' }, activity: 'free' },
  6: { sport: 'run', outfit: {}, activity: 'run' },
};
const NAMES = { 2: 'Léa', 3: 'Marc', 4: 'Zoé', 5: 'Paul', 6: 'Nina' };

module.exports = async function tenue({ playwright, browser, url }) {
  const context = await newContext(browser, {
    ...playwright.devices['iPhone 13 landscape'],
    viewport: { width: 844, height: 390 },
    screen: { width: 844, height: 390 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  watchErrors(page, errors);
  await page.route('**/api/**', (r) => {
    const name = new URL(r.request().url()).pathname.split('/').pop();
    const body = name === 'me' ? { user: USER, methods: METHODS } : name === 'friends' ? { friends: [{ id: 'u-lea', name: 'Léa' }, { id: 'u-marc', name: 'Marc' }] } : {};
    return r.fulfill({ status: name === 'me' || name === 'friends' ? 200 : 404, contentType: 'application/json', body: JSON.stringify(body) });
  });

  await page.goto(url, { waitUntil: 'load' });
  const start = await page.evaluate(async () => {
    const { COL_DES_ERABLES } = await import('/src/domain/course/courses/col-des-erables.ts');
    const { Journey } = await import('/src/domain/sim/journey.ts');
    const at = new Journey(COL_DES_ERABLES).locate(0);
    return { edgeRank: [...COL_DES_ERABLES.edges.keys()].indexOf(at.edgeId), forward: at.forward, lengthM: COL_DES_ERABLES.edges.get(at.edgeId).lengthM };
  });
  const toRoadS = (d) => (start.forward ? d : start.lengthM - d);

  // La salle simulée : les coureurs restent sur place (devant le départ), Zoé n'est pas en sortie. Les arrêtés passant après
  // les autres, Nina, quatrième de ceux qui roulent, est au-delà des trois plus proches.
  const RIDERS = [
    { slot: 2, aheadM: 9, speedMs: 3, cadence: 88, riding: true },
    { slot: 3, aheadM: 16, speedMs: 3, cadence: 170, riding: true },
    { slot: 4, aheadM: 6, speedMs: 0, cadence: 0, riding: false },
    { slot: 5, aheadM: 12, speedMs: 3, cadence: 85, riding: true },
    { slot: 6, aheadM: 20, speedMs: 3, cadence: 165, riding: true },
  ];
  const heard = [];
  let positions = 0;
  let pings = 0;
  let running = 0;
  const t0 = Date.now();
  let timer;
  // Qui est parti de la salle (Marc, un moment), et de quoi le dire à la page.
  const gone = new Set();
  let say;
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => {
    const send = (say = (m) => ws.send(JSON.stringify(m)));
    send({ type: 'welcome', slot: 1, members: [{ slot: 1, name: 'Tom L.' }, ...RIDERS.map(({ slot }) => ({ slot, name: NAMES[slot], look: LOOKS[slot] }))] });
    timer = setInterval(() => {
      const present = RIDERS.filter((r) => !gone.has(r.slot));
      const buf = Buffer.alloc(2 + present.length * 20);
      buf[0] = 0x81;
      buf[1] = present.length;
      present.forEach((r, i) => {
        const at = 2 + i * 20;
        buf.writeUInt16LE(r.slot, at);
        buf[at + 2] = (start.forward ? 1 : 0) | (r.riding ? 8 : 0);
        buf.writeUInt16LE(start.edgeRank, at + 3);
        buf.writeUInt16LE(0xffff, at + 5);
        buf.writeUInt32LE(Math.round(toRoadS(r.aheadM) * 100), at + 7);
        buf.writeUInt32LE((Date.now() - t0) >>> 0, at + 11);
        buf.writeUInt16LE(r.speedMs * 100, at + 15);
        buf.writeUInt16LE(200, at + 17);
        buf[at + 19] = r.cadence;
      });
      ws.send(buf);
    }, 250);
    ws.onClose(() => clearInterval(timer));
    ws.onMessage((raw) => {
      if (typeof raw !== 'string') {
        positions++;
        // Position envoyée : « en sortie » avec des pas par minute.
        if (raw[1] & 8 && raw[18] > 100) running++;
        return;
      }
      if (raw === 'ping') return void pings++;
      const msg = JSON.parse(raw);
      heard.push(msg);
      if (msg.type === 'time') send({ type: 'time', c: msg.c, s: Date.now() });
      if (msg.type === 'who') {
        send({
          type: 'who',
          riders: [2, 3].filter((slot) => !gone.has(slot)).map((slot) => ({ slot, name: NAMES[slot], uid: slot === 2 ? 'u-lea' : 'u-marc', open: true, friend: false, riding: slot === 2, activity: LOOKS[slot].activity })),
          groups: [],
          total: 2,
        });
      }
    });
  });
  await page.reload({ waitUntil: 'load' });

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const profile = activeProfile()?.name ?? 'iphone13';
  const shot = (name) => {
    fs.mkdirSync(path.join(ROOT, '.e2e'), { recursive: true });
    return screenshot(page, path.join(ROOT, '.e2e', `tenue-${profile}-${name}.png`));
  };
  // Large : un runner sans GPU se fige plusieurs secondes ; l'attente rend la main dès que l'état est là.
  const waitFor = async (fn, ms = 60_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await fn()) return true;
      await sleep(200);
    }
    return false;
  };
  const inPage = (fn, ms) => waitFor(() => page.evaluate(fn), ms);
  const looked = () => heard.filter((m) => m.type === 'look').at(-1);

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const text = (sel) => [...document.querySelectorAll(sel)].map((n) => n.textContent.trim());
      return {
        label,
        visitors: text('.garage-visitor').join(),
        visitorsFit: [...document.querySelectorAll('.garage-visitor')].every((b) => {
          const r = b.getBoundingClientRect();
          return !r.width || (r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight);
        }),
        behindDoor: JSON.stringify(globalThis.__moulinetteFriends?.() ?? []),
        others: (globalThis.__moulinetteOthers?.() ?? []).sort((a, b) => a.slot - b.slot),
        doing: text('.rider-tag-doing').filter(Boolean),
        nearby: text('.rn-row:not(.rn-me) .rn-name'),
      };
    }, label),
  );

  // La page est visible à l'arrêt, sur l'accueil : elle dit sa place une fois, puis seulement un signe de vie, pour que la
  // salle puisse s'endormir.
  if (!(await waitFor(async () => positions >= 1 && pings >= 1, 30_000))) steps.fail(`à l'arrêt : ${positions} place, ${pings} signe de vie`);
  await sleep(3000);
  const before = positions;
  await sleep(6000);
  if (positions !== before) steps.fail(`à l'arrêt, la page redit sa place sans qu'elle change (${positions - before} envois en 6 s)`);

  // Derrière la porte : Léa à vélo, Marc à pied, et ce que chacun fait.
  await inPage(() => document.querySelector('.home').dataset.garage !== undefined && document.querySelector('.home').dataset.garage !== 'loading', 150_000);
  // Au repos, porte levée : la toucher mènerait au mur des sorties, qui cache les noms.
  await inPage(() => document.querySelectorAll('.garage-visitor').length === 2);
  if (!(await inPage(() => /"shown":"run"/.test(JSON.stringify(globalThis.__moulinetteFriends?.() ?? [])), 120_000))) steps.fail('Marc ne paraît pas à pied derrière la porte');
  await sleep(1500);
  await steps.mark('les amis à la porte', (s) => {
    if (s.visitors !== 'Léa▸Sortie libre,MarcCourse') return `étiquettes : ${s.visitors}`;
    if (!s.visitorsFit) return 'une étiquette sort de l’écran';
    if (s.behindDoor !== '[{"slot":2,"shown":"bike"},{"slot":3,"shown":"run"}]') return `dehors : ${s.behindDoor}`;
  });
  await shot('porte');

  // Marc quitte la salle, liste fermée : il n'est plus dehors. À son retour, la page redemande d'elle-même qui est là.
  const behind = () => page.evaluate(() => JSON.stringify(globalThis.__moulinetteFriends?.() ?? []));
  const asked = () => heard.filter((m) => m.type === 'who').length;
  gone.add(3);
  say({ type: 'leave', slot: 3 });
  if (!(await waitFor(async () => (await behind()) === '[{"slot":2,"shown":"bike"}]'))) steps.fail(`Marc parti, dehors : ${await behind()}`);
  const before3 = asked();
  gone.delete(3);
  say({ type: 'join', slot: 3, name: NAMES[3] });
  say({ type: 'look', slot: 3, ...LOOKS[3] });
  if (!(await waitFor(async () => asked() > before3, 30_000))) steps.fail('au retour de Marc, la page ne redemande pas qui est là');
  if (!(await waitFor(async () => (await behind()) === '[{"slot":2,"shown":"bike"},{"slot":3,"shown":"run"}]'))) steps.fail(`Marc revenu, dehors : ${await behind()}`);

  // Sur la route, sans rouler : chacun dans sa tenue, à son nom.
  await page.evaluate(() => (location.hash = '#sortie'));
  // Sans carte graphique, WebKit met plusieurs minutes à construire la vue, puis à préparer le coureur à pied (chargé et
  // compilé au premier qui court) : les durées sont dites, et les attentes larges (une réussite n'attend pas).
  let since = Date.now();
  const took = () => `${Math.round((Date.now() - since) / 1000)} s`;
  // 600 s : sans carte graphique, cette vue a mis jusqu'à 352 s sous WebKit (le scénario se joue seul, liste ALONE d'impact.cjs).
  if (!(await waitForRender(page, 600_000))) {
    const last = await page.evaluate(() => (document.getElementById('log')?.textContent ?? '').trim().split('\n').slice(-5).join(' / '));
    steps.fail(`la vue 3D ne s’est pas construite (fin du journal : ${last})`);
  }
  console.log(`  vue 3D en ${took()}`);
  since = Date.now();
  if (!(await inPage(() => (globalThis.__moulinetteOthers?.() ?? []).some((o) => o.slot === 3 && o.sport === 'run'), 300_000))) {
    const loaded = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.includes('runner')).length);
    steps.fail(`Marc n’est pas à pied sur la route ${took()} après la vue (modèle à pied demandé ${loaded} fois)`);
  }
  console.log(`  Marc à pied ${took()} après la vue`);
  // Sa combinaison se construit une étape par image puis se compile ; le modèle allégé de Nina se prépare de même.
  since = Date.now();
  const dressed = () => {
    const others = globalThis.__moulinetteOthers?.() ?? [];
    return others.some((o) => o.slot === 3 && o.prints) && others.some((o) => o.slot === 6 && o.sport === 'run' && o.light);
  };
  if (!(await inPage(dressed, 300_000))) steps.fail(`combinaison ou modèle allégé absents ${took()} plus tard : ${await page.evaluate(() => JSON.stringify(globalThis.__moulinetteOthers?.() ?? []))}`);
  console.log(`  combinaison et modèle allégé ${took()} plus tard`);
  await inPage(() => [...document.querySelectorAll('.rider-tag-doing')].some((n) => n.textContent));
  await steps.mark('sur la route', (s) => {
    const [lea, marc, zoe, paul, nina] = s.others;
    if (s.others.length !== 5) return `coureurs dessinés : ${JSON.stringify(s.others)}`;
    if (lea.sport !== 'bike' || lea.jersey !== CORAIL || lea.wearer !== 'Léa') return `Léa : ${JSON.stringify(lea)}`;
    if (marc.sport !== 'run' || marc.wearer !== 'Marc' || !marc.prints || marc.light) return `Marc : ${JSON.stringify(marc)}`;
    if (paul.sport !== 'bike' || paul.wearer !== 'Paul') return `Paul : ${JSON.stringify(paul)}`;
    if (nina.sport !== 'run' || nina.wearer !== 'Nina' || !nina.light || nina.prints) return `Nina : ${JSON.stringify(nina)}`;
    if (zoe.sport !== 'bike' || zoe.wearer !== 'Zoé') return `Zoé : ${JSON.stringify(zoe)}`;
    if (!s.doing.length || !s.doing.every((d) => ['Sortie libre', 'Course', 'À l’arrêt'].includes(d))) return `activités : ${s.doing}`;
    if (s.nearby.includes('Zoé')) return 'Zoé, arrêtée, est dans l’encart';
  });
  await shot('route');

  // La salle dit qui détient un maillot de record : à pois rouges (blanc) pour Léa, vert pour Paul et pour Zoé, qui n'a pas
  // choisi de le porter et garde sa tenue ; puis plus personne.
  const jerseyOf = (slot) => page.evaluate((slot) => (globalThis.__moulinetteOthers?.() ?? []).find((o) => o.slot === slot)?.jersey, slot);
  const worn = (lea, paul, zoe) => async () => (await jerseyOf(2)) === lea && (await jerseyOf(5)) === paul && (await jerseyOf(4)) === zoe;
  if (!heard.some((m) => m.type === 'jerseysChanged')) steps.fail('la page ne demande pas les maillots');
  const usual = await jerseyOf(5);
  const zoes = await jerseyOf(4);
  say({ type: 'jerseys', slots: { 2: 'polka', 4: 'green', 5: 'green' } });
  if (!(await waitFor(worn(0xffffff, 0x15a04a, zoes)))) steps.fail(`maillots des records absents : ${await page.evaluate(() => JSON.stringify(globalThis.__moulinetteOthers?.() ?? []))}`);
  await shot('maillots');
  say({ type: 'jerseys', slots: {} });
  if (!(await waitFor(worn(CORAIL, usual, zoes)))) steps.fail('les maillots perdus restent portés');

  // Moi : je passe en course à pied au garage, les autres l'apprennent.
  await page.evaluate(() => (location.hash = '#accueil'));
  await sleep(500);
  await page.evaluate(() => document.querySelector('#garage-sport [data-sport="run"]')?.click());
  if (!(await waitFor(async () => looked()?.sport === 'run', 15_000))) steps.fail(`sport non annoncé : ${JSON.stringify(looked())}`);
  if (looked()?.activity !== 'idle') steps.fail(`à l'arrêt, activité annoncée : ${looked()?.activity}`);

  // Une course au tapis simulé : l'activité et les pas partent à la salle.
  await click('connect-treadmill-sim');
  await inPage(() => document.getElementById('state-treadmill')?.textContent?.trim() === 'Connecté');
  await page.evaluate(() => {
    const belt = document.getElementById('belt');
    belt.value = '10';
    belt.dispatchEvent(new Event('input', { bubbles: true }));
    location.hash = '#sortie';
  });
  await sleep(2000);
  await page.evaluate(() => {
    const toggle = document.getElementById('ride-toggle');
    if (toggle.textContent.trim() === 'Démarrer la course') toggle.click();
  });
  if (!(await waitFor(async () => looked()?.activity === 'run', 150_000))) steps.fail(`course non annoncée : ${JSON.stringify(looked())}`);
  if (!(await waitFor(async () => running > 0, 150_000))) steps.fail('la course n’envoie pas sa position avec ses pas');

  clearInterval(timer);
  const real = errors.filter((e) => !/Failed to load resource|WebSocket connection/.test(e));
  if (real.length) steps.fail(`erreurs de la page : ${real.slice(0, 3).join(' | ')}`);
  await context.close();
  return { trace: { steps: steps.list, heard: heard.map((m) => m.type) }, failures: steps.failures };
};
