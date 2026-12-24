'use strict';
// Dépassements (docs/design/depassements.md) : dans une salle simulée, un coureur arrêté est posé 20 m devant le joueur,
// qui déboîte à gauche pour le doubler puis se rabat ; puis avec quelqu'un en face à la même hauteur, puis avec trois
// coureurs au même endroit. Jamais le joueur ne franchit la ligne centrale, et il change de ligne sans saut. Sa place se
// lit sur le canevas (`data-lane`, en m, positif à gauche), relevée à chaque image où elle change.
const { sleep, Steps, newContext, watchErrors, waitForRender } = require('../lib.cjs');

const USER = { id: 'u1', displayName: 'Tom L.', nameConfirmed: true };
const METHODS = { strava: true, dev: false };
const AHEAD_M = 20;

module.exports = async function passing({ playwright, browser, url }) {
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
    return r.fulfill({ status: name === 'me' ? 200 : 404, contentType: 'application/json', body: JSON.stringify(name === 'me' ? { user: USER, methods: METHODS } : {}) });
  });

  // La salle simulée : à chaque état reçu du joueur, elle renvoie les coureurs posés par la phase en cours.
  const room = { phase: undefined, placed: undefined, riding: false };
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => {
    ws.send(JSON.stringify({ type: 'welcome', slot: 1, members: [{ slot: 1, name: 'Tom L.' }, { slot: 2, name: 'Lucie' }, { slot: 7, name: 'Marc' }, { slot: 8, name: 'Nina' }] }));
    ws.onMessage(async (raw) => {
      if (typeof raw === 'string') return;
      try {
        const out = await page.evaluate(async ({ bytes, phase, placed, aheadM }) => {
          const { StateCodec } = await import('/src/infra/net/protocol.ts');
          const { WORLDS: network } = await import('/src/domain/course/courses/worlds.ts');
          const codec = new StateCodec(network);
          const me = codec.decodeState(new Uint8Array(bytes).buffer);
          if (!me) return undefined;
          const seen = { riding: me.riding, speedMs: me.speedMs, s: Math.round(me.pos.s), edgeM: Math.round(network.edges.get(me.pos.edgeId).lengthM) };
          if (!phase || !me.riding) return seen;
          if (!placed) {
            const s = me.pos.s + (me.pos.forward ? aheadM : -aheadM);
            if (s < 30 || s > network.edges.get(me.pos.edgeId).lengthM - 30) return seen; // trop près d'un carrefour
            placed = phase.map(({ slot, facing }) => ({ slot, pos: { edgeId: me.pos.edgeId, forward: facing ? !me.pos.forward : me.pos.forward, s } }));
          }
          const tMs = Math.round(performance.now());
          const buf = codec.encodeSnapshot(placed.map(({ slot, pos }) => ({ slot, state: { pos, tMs, speedMs: 0, powerW: 0, cadenceRpm: 0, riding: true } })));
          return { ...seen, placed, snapshot: [...new Uint8Array(buf)] };
        }, { bytes: [...raw], phase: room.phase, placed: room.placed, aheadM: AHEAD_M });
        if (!out) return;
        room.riding = out.riding;
        room.seen = { speedMs: out.speedMs, s: out.s, edgeM: out.edgeM };
        if (out.placed) room.placed = out.placed;
        if (out.snapshot) ws.send(Buffer.from(out.snapshot));
      } catch (e) {
        errors.push(`salle simulée : ${e.message}`);
      }
    });
  });
  await page.goto(url, { waitUntil: 'load' });
  await sleep(1500);
  await waitForRender(page);

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const waitFor = async (fn, ms = 30_000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await fn()) return true;
      await sleep(150);
    }
    return false;
  };
  await click('connect-sim');
  await waitFor(() => page.evaluate(() => document.getElementById('state')?.textContent === 'Connecté'));
  await page.evaluate(() => (location.hash = '#sortie'));
  // Le départ automatique (premier coup de pédale du trainer simulé) lance la sortie ; sur une machine lente il peut
  // tarder. Le bouton dit si elle tourne : on ne le touche que si elle ne tourne pas, sinon le clic l'arrêterait.
  const rideOn = () => page.evaluate(() => document.getElementById('ride-toggle')?.textContent?.trim() === 'Arrêter la sortie');
  // Voir et toucher dans le même appel : sur une page figée par le rendu, le départ automatique peut passer entre les deux,
  // et le clic arrêterait la sortie qu'il vient de lancer.
  const startIfStopped = () => page.evaluate(() => {
    const button = document.getElementById('ride-toggle');
    if (button && button.textContent?.trim() !== 'Arrêter la sortie') button.click();
  });
  if (!(await waitFor(rideOn, 20_000))) await startIfStopped();
  // La salle ne le sait qu'aux états reçus, qui tardent autant que les images : on attend longtemps, et on le dit.
  const started = await waitFor(() => room.riding, 240_000);
  // La page relève elle-même la place du joueur, à chaque image où elle change : un dépassement ne dure que quelques
  // secondes, et un saut ne se voit que d'une image à l'autre.
  // La place est écrite à la première image de la sortie, qui tarde sur une machine lente.
  await page.waitForSelector('canvas[data-lane]', { state: 'attached', timeout: 90_000 });
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas[data-lane]');
    window.__lanes = [Number(canvas.dataset.lane)];
    new MutationObserver(() => window.__lanes.push(Number(canvas.dataset.lane))).observe(canvas, { attributeFilter: ['data-lane'] });
  });
  const read = () => page.evaluate(() => {
    const lanes = window.__lanes;
    const jump = Math.max(0, ...lanes.slice(1).map((v, i) => Math.abs(v - lanes[i])));
    return { now: lanes.at(-1) ?? null, max: Math.max(...lanes), jump: Math.round(jump * 10) / 10 };
  });
  const steps = new Steps(async (label) => ({ label, riding: room.riding, ...(await read()) }));
  if (!started) steps.fail('la sortie n’a pas démarré au bout de 4 min');
  /** Pose les coureurs de `phase`, attend le déport puis le rabattement. */
  const overtake = async (phase) => {
    await page.evaluate(() => (window.__lanes = [window.__lanes.at(-1) ?? -1.6]));
    room.placed = undefined;
    room.phase = phase;
    await waitFor(async () => (await read()).max > -1.2, 60_000);
    await waitFor(async () => (await read()).now <= -1.5, 60_000);
  };

  await steps.mark('seul : voie de droite', (s) => (s.now === -1.6 ? undefined : `place = ${s.now}`));

  await overtake([{ slot: 2 }]);
  // Ce que la salle a reçu du joueur, écrit dans l'échec : sans cela, « pas de déport » ne dit pas pourquoi.
  const why = () => `en sortie : ${room.riding}, coureurs posés : ${!!room.placed}, joueur : ${JSON.stringify(room.seen)}`;
  /** Ligne centrale jamais franchie, et jamais plus de 20 cm d'une image à l'autre. */
  const clean = (s) => {
    if (!(s.max <= -0.4)) return `place la plus à gauche = ${s.max}, sur la voie d’en face`;
    if (!(s.jump <= 0.2)) return `saut de ${s.jump} m d’une image à l’autre`;
  };
  await steps.mark('doubler : déport à gauche, puis rabattement', (s) => {
    if (!(s.max >= -0.5)) return `place la plus à gauche = ${s.max}, attendu au moins −0,5 (${why()})`;
    if (!(s.now <= -1.5)) return `place après le dépassement = ${s.now}`;
    return clean(s);
  });

  await overtake([{ slot: 7 }, { slot: 8, facing: true }]);
  await steps.mark('doubler avec quelqu’un en face : on reste de son côté', (s) => {
    if (!(s.max > -1.2)) return `pas de déport : ${s.max} (${why()})`;
    return clean(s);
  });

  await overtake([{ slot: 2 }, { slot: 7 }, { slot: 8 }]);
  await steps.mark('doubler un peloton : toujours dans sa voie', (s) => {
    if (!(s.max > -1.2)) return `pas de déport : ${s.max} (${why()})`;
    return clean(s);
  });

  const real = errors.filter((e) => !/Failed to load resource|WebSocket connection/.test(e));
  if (real.length) steps.fail(`erreurs de la page : ${real.slice(0, 3).join(' | ')}`);
  return { trace: { steps: steps.list }, failures: steps.failures };
};
