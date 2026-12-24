'use strict';
// Ce que les autres voient (docs/design/salle.md) : compte connecté, salle simulée avec deux amis, Lucie sur son vélo de
// triathlon à roue pleine en maillot corail et Marc à pied en maillot soleil. Derrière la porte du garage, l'une est à vélo
// et l'autre à pied. Marc quitte la salle : il n'est plus dehors (et pas redessiné à vélo) ; il revient sous un autre numéro
// et reparaît à pied, liste de la porte fermée. En sortie, ils sont dessinés dans leur sport, avec leur maillot (sur la
// route et sur leur pastille), leur nom et leur vélo. Lucie revient au vélo de route, puis passe à la course : toujours
// deux coureurs, elle à pied. Puis mon garage passe en course, avec le tapis simulé : la page l'annonce à la salle
// (`look`) et envoie sa position pendant la course. Captures dans `.e2e/tenue-<profil>-*.png`.
// Sans scène 3D (garage « failed »), rien n'est dessiné derrière la porte : ces étapes-là sont sautées, et c'est dit.
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, sleep, Steps, newContext, watchErrors, waitForRender, screenshot, activeProfile } = require('../lib.cjs');

const USER = { id: 'u1', displayName: 'Tom L.', nameConfirmed: true };
const METHODS = { strava: true, dev: false };
const FRIENDS = [{ id: 'u-lucie', name: 'Lucie' }, { id: 'u-marc', name: 'Marc' }];
const CORAIL = 0xff6b5a;
const SOLEIL = 0xffc93c;
const AZUR = 0x2f9bff;
const RGB = (color) => `rgb(${color >> 16}, ${(color >> 8) & 0xff}, ${color & 0xff})`;
/** Les amis : leur place dans la salle, leur allure et où ils attendent, devant le départ. */
const RIDERS = [
  { slot: 2, name: 'Lucie', uid: 'u-lucie', aheadM: 8, look: { sport: 'bike', outfit: { jersey: 'jersey-corail', bike: 'velo-triathlon', wheel: 'roue-pleine' } } },
  { slot: 3, name: 'Marc', uid: 'u-marc', aheadM: 14, look: { sport: 'run', outfit: { jersey: 'jersey-soleil' } } },
];
/** Sans carte graphique, le garage, la route et le coureur à pied mettent longtemps à paraître (iPad surtout). */
const SLOW_MS = 150_000;

module.exports = async function tenue({ browser, url }) {
  const context = await newContext(browser, { viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  // La route et le garage se dessinent au processeur : un geste peut attendre longtemps que la page réponde.
  page.setDefaultTimeout(60_000);
  const errors = [];
  watchErrors(page, errors);
  await page.route('**/api/**', (r) => {
    const name = new URL(r.request().url()).pathname.split('/').pop();
    const body = name === 'me' ? { user: USER, methods: METHODS } : name === 'friends' ? { friends: FRIENDS } : {};
    return r.fulfill({ status: name === 'me' || name === 'friends' ? 200 : 404, contentType: 'application/json', body: JSON.stringify(body) });
  });

  // La place du départ : là où la page me pose tant que je n'ai pas roulé.
  await page.goto(url, { waitUntil: 'load' });
  const start = await page.evaluate(async () => {
    const { WORLDS } = await import('/src/domain/course/courses/worlds.ts');
    const { COL_DES_ERABLES } = await import('/src/domain/course/courses/col-des-erables.ts');
    const { Journey } = await import('/src/domain/sim/journey.ts');
    const at = new Journey(COL_DES_ERABLES).locate(0);
    return { edgeRank: [...WORLDS.edges.keys()].indexOf(at.edgeId), forward: at.forward, lengthM: WORLDS.edges.get(at.edgeId).lengthM };
  });

  // La salle simulée : les deux amis, arrêtés devant le départ ; elle note ce que la page lui dit (texte et états binaires).
  // Qui est dans la salle en ce moment : un ami peut la quitter puis y revenir sous un autre numéro.
  let present = RIDERS.map((r) => ({ ...r }));
  const heard = [];
  const states = [];
  let socket;
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => {
    socket = ws;
    ws.send(JSON.stringify({ type: 'welcome', slot: 1, members: [{ slot: 1, name: USER.displayName }, ...present.map(({ slot, name, look }) => ({ slot, name, look }))] }));
    const timer = setInterval(() => {
      // Un instantané (protocol.ts) : 2 octets, puis 20 par coureur.
      const buf = Buffer.alloc(2 + present.length * 20);
      buf[0] = 0x81;
      buf[1] = present.length;
      present.forEach(({ slot, aheadM }, k) => {
        const at = 2 + k * 20;
        buf.writeUInt16LE(slot, at);
        buf[at + 2] = (start.forward ? 1 : 0) | 8; // en sortie
        buf.writeUInt16LE(start.edgeRank, at + 3);
        buf.writeUInt16LE(0xffff, at + 5);
        buf.writeUInt32LE(Math.round((start.forward ? aheadM : start.lengthM - aheadM) * 100), at + 7);
        buf.writeUInt32LE(Date.now() >>> 0, at + 11);
      });
      ws.send(buf);
    }, 250);
    ws.onClose(() => clearInterval(timer));
    ws.onMessage((raw) => {
      if (typeof raw !== 'string') {
        // Mon état (19 octets) : drapeaux, vitesse en cm/s, cadence.
        if (raw.length === 19 && raw[0] === 0x01) states.push({ riding: !!(raw[1] & 8), speedMs: raw.readUInt16LE(14) / 100, cadence: raw[18] });
        return;
      }
      const msg = JSON.parse(raw);
      heard.push(msg);
      if (msg.type === 'time') ws.send(JSON.stringify({ type: 'time', c: msg.c, s: Date.now() }));
      if (msg.type === 'who') {
        const riders = present.map(({ slot, name, uid }) => ({ slot, name, uid, riding: true, friend: true, open: true }));
        ws.send(JSON.stringify({ type: 'who', riders, groups: [], total: riders.length }));
      }
    });
  });
  await page.reload({ waitUntil: 'load' });

  const profile = activeProfile()?.name ?? 'desktop';
  const shot = (name) => {
    const dir = path.join(ROOT, '.e2e');
    fs.mkdirSync(dir, { recursive: true });
    return screenshot(page, path.join(dir, `tenue-${profile}-${name}.png`));
  };
  /** Combien de fois la page a demandé qui est là. */
  const asked = () => heard.filter((m) => m.type === 'who').length;
  const click = (selector) => page.evaluate((s) => document.querySelector(s)?.click(), selector);
  const go = (hash) => page.evaluate((h) => (location.hash = h), hash);
  const waitFor = async (fn, ms = 15_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await fn()) return true;
      await sleep(250);
    }
    return false;
  };
  const read = () =>
    page.evaluate(() => ({
      garage: document.querySelector('.home')?.dataset.garage ?? null,
      // Derrière la porte : qui est dessiné, à vélo ou à pied.
      door: [...(globalThis.__moulinetteFriends ?? [])].sort((a, b) => a.slot - b.slot),
      // Sur la route : sport, couleur du maillot, nom au dos, et à vélo le modèle et ses options.
      road: [...(globalThis.__moulinetteOthers?.() ?? [])].sort((a, b) => a.slot - b.slot).map(({ slot, sport, jersey, wearer, bike, options }) => ({ slot, sport, jersey, wearer, bike, options })),
      // La pastille de chaque coureur de l'encart.
      dots: Object.fromEntries(
        [...document.querySelectorAll('#near .rn-row:not(.rn-me)')].map((r) => [r.querySelector('.rn-name').textContent, r.querySelector('.rn-dot').style.backgroundColor]).sort((a, b) => a[0].localeCompare(b[0])),
      ),
    }));
  const steps = new Steps(async (label) => ({ label, ...(await read()) }));
  /** Attend que la page montre `want` (ou le temps imparti), puis le relève comme une étape. */
  const expect = async (label, want, ms = SLOW_MS) => {
    const same = (s) => Object.entries(want).every(([key, value]) => JSON.stringify(s[key]) === JSON.stringify(value));
    await waitFor(async () => same(await read()), ms);
    await steps.mark(label, (s) => (same(s) ? undefined : Object.entries(want).map(([key, value]) => `${key} = ${JSON.stringify(s[key])}, attendu ${JSON.stringify(value)}`).join(' ; ')));
  };

  // 1. La porte du garage : mes deux amis, chacun dans son sport.
  if (!(await waitFor(async () => /^(ready|failed)$/.test((await read()).garage ?? ''), SLOW_MS))) steps.fail(`garage : ${(await read()).garage}`);
  const scene = (await read()).garage !== 'failed';
  if (!scene) console.log('  garage sans scène : personne n’est dessiné derrière la porte, ces étapes sont sautées');
  const lucieDehors = { slot: 2, sport: 'bike', shown: 'bike', bike: 'tri', options: ['rear_disc'] };
  await click('[data-spot="door"]');
  if (scene) {
    await expect('derrière la porte : une sur son vélo de triathlon, un à pied', { door: [lucieDehors, { slot: 3, sport: 'run', shown: 'run' }] });
    await shot('porte');
  }
  await page.keyboard.press('Escape');
  if (!(await waitFor(() => asked() > 0, SLOW_MS))) steps.fail('au garage, la page ne demande pas qui est là');

  // Marc quitte la salle, liste fermée, puis revient sous un autre numéro : la page redemande d'elle-même qui est là.
  const gone = present.find((r) => r.slot === 3);
  present = present.filter((r) => r !== gone);
  socket.send(JSON.stringify({ type: 'leave', slot: gone.slot }));
  if (scene) await expect('Marc parti : il n’est plus dehors, ni à pied ni à vélo', { door: [lucieDehors] });
  const before = asked();
  present.push({ ...gone, slot: 4 });
  socket.send(JSON.stringify({ type: 'join', slot: 4, name: gone.name }));
  socket.send(JSON.stringify({ type: 'look', slot: 4, ...gone.look }));
  if (!(await waitFor(() => asked() > before, 30_000))) steps.fail('au retour de Marc, la page ne redemande pas qui est là');
  if (scene) await expect('Marc revenu : de nouveau dehors, à pied', { door: [lucieDehors, { slot: 4, sport: 'run', shown: 'run' }] });

  // 2. En sortie (sans rouler : ils sont devant moi au départ).
  await go('#sortie');
  if (!(await waitForRender(page))) steps.fail('la vue 3D n’est pas prête');
  const marc = { slot: 4, sport: 'run', jersey: SOLEIL, wearer: 'Marc' };
  await expect('sur la route : leur sport, leur maillot, leur nom, son vélo de triathlon', {
    road: [{ slot: 2, sport: 'bike', jersey: CORAIL, wearer: 'Lucie', bike: 'tri', options: ['rear_disc'] }, marc],
    dots: { Lucie: RGB(CORAIL), Marc: RGB(SOLEIL) },
  });
  await shot('route');

  // Lucie reprend son vélo de route, sans recharger.
  socket.send(JSON.stringify({ type: 'look', slot: 2, sport: 'bike', outfit: { jersey: 'jersey-corail' } }));
  await expect('Lucie reprend le vélo de route', {
    road: [{ slot: 2, sport: 'bike', jersey: CORAIL, wearer: 'Lucie', bike: 'road', options: [] }, marc],
  });

  // Lucie passe à la course et change de maillot : toujours deux coureurs, elle à pied, sans recharger.
  socket.send(JSON.stringify({ type: 'look', slot: 2, sport: 'run', outfit: { jersey: 'jersey-azur' } }));
  await expect('Lucie passe à la course : à pied, toujours deux coureurs', {
    road: [{ slot: 2, sport: 'run', jersey: AZUR, wearer: 'Lucie' }, marc],
    dots: { Lucie: RGB(AZUR), Marc: RGB(SOLEIL) },
  });

  // 3. Mon garage passe en course : la page l'annonce, avant même le départ.
  const lastLook = () => heard.filter((m) => m.type === 'look').at(-1);
  await go('#appareils');
  await sleep(500);
  await click('#garage-sport [data-sport="run"]');
  if (!(await waitFor(() => lastLook()?.sport === 'run', 30_000))) steps.fail(`garage en course : la salle a reçu ${JSON.stringify(lastLook())}`);
  await click('#connect-treadmill-sim');
  await waitFor(() => page.evaluate(() => document.getElementById('state-treadmill')?.textContent?.trim() === 'Connecté'), 30_000);
  await page.evaluate(() => {
    const belt = document.getElementById('belt');
    belt.value = '10';
    belt.dispatchEvent(new Event('input', { bubbles: true }));
  });

  // 4. La course : ma position part à la salle, avec la cadence de mes pas.
  await go('#sortie');
  await sleep(500);
  const toggle = () => page.evaluate(() => document.getElementById('ride-toggle')?.textContent?.trim() ?? null);
  await waitFor(async () => /course/.test((await toggle()) ?? ''), 30_000);
  const sent = states.length;
  if ((await toggle()) === 'Démarrer la course') await click('#ride-toggle');
  const running = () => states.slice(sent).filter((s) => s.riding && s.speedMs > 1 && s.cadence >= 100);
  // La bande accélère d'environ 1 km/h par seconde, et la page sert la course de loin en loin : délai large.
  if (!(await waitFor(() => running().length >= 3, SLOW_MS))) steps.fail(`course : états reçus ${JSON.stringify(states.slice(sent).slice(-3))} (${states.length - sent})`);
  if (lastLook()?.sport !== 'run') steps.fail(`pendant la course : allure ${JSON.stringify(lastLook())}`);
  await shot('course');
  if ((await toggle()) === 'Arrêter la course') await click('#ride-toggle');

  const real = errors.filter((e) => !/Failed to load resource|WebSocket connection/.test(e));
  if (real.length) steps.fail(`erreurs de la page : ${real.slice(0, 3).join(' | ')}`);
  await context.close();
  return { trace: { steps: steps.list, heard: heard.map((m) => m.type), states: states.length }, failures: steps.failures };
};
