'use strict';
// Séance de groupe, carrefour (docs/design/groupe.md) : le créateur du groupe choisit la route, les autres la suivent.
// Le groupe est créé « en retard » (départ dans le passé) : la sortie rejoue la simulation d'un trait et arrive avant le
// premier carrefour (600 m quand je suis le créateur, 300 m en suiveur). Deux fois : d’abord en créateur (je choisis, mon
// choix part à la salle et me revient), puis en suiveur
// (les touches sont grisées, la route du créateur s'affiche). iPhone 13 en paysage, plein écran.
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, sleep, Steps, newContext, watchErrors, waitForRender, screenshot } = require('../lib.cjs');

const USER = { id: 'u1', displayName: 'Tom L.', nameConfirmed: true };
const METHODS = { strava: true, dev: false };

module.exports = async function route({ playwright, browser, url }) {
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
  await page.goto(url, { waitUntil: 'load' });

  /** Où est le premier carrefour, et combien de temps de groupe il faut pour arriver à `backM` m de lui avec cette séance. */
  const plan = (workout, ref, backM) =>
    page.evaluate(async ({ workout, ref, backM }) => {
      const { COL_DES_ERABLES } = await import('/src/domain/course/courses/col-des-erables.ts');
      const { Journey } = await import('/src/domain/sim/journey.ts');
      const { Ride } = await import('/src/domain/sim/ride.ts');
      const { GroupPace, groupRider } = await import('/src/domain/group/group-pace.ts');
      const probe = new Journey(COL_DES_ERABLES);
      let junction;
      for (let d = 0; d < 20_000 && !junction; d += 5) {
        probe.update(d);
        const p = probe.pendingJunction(d);
        if (p) junction = { atM: p.atM, legIndex: p.legIndex, count: p.options.length, selected: p.selected };
      }
      const journey = new Journey(COL_DES_ERABLES);
      const ride = new Ride(journey, groupRider(ref));
      let t = 0;
      const pace = new GroupPace(workout, () => t, ref);
      while (t < 3_600_000 && ride.snapshot().distanceM < junction.atM - backM) {
        t += 1000;
        pace.advance(ride);
      }
      return { elapsedMs: t, junction };
    }, { workout, ref, backM });

  // La salle simulée : un groupe est créé « en retard » ; le créateur est moi (numéro 1) ou Lucie (numéro 2).
  const heard = [];
  let leaderSlot = 1;
  let junction;
  let theirChoice = 0;
  let socket;
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => {
    socket = ws;
    const send = (m) => ws.send(JSON.stringify(m));
    send({ type: 'welcome', slot: 1, members: [{ slot: 1, name: 'Tom L.' }, { slot: 2, name: 'Lucie' }] });
    ws.onMessage(async (raw) => {
      if (typeof raw !== 'string' || raw === 'ping') return;
      const msg = JSON.parse(raw);
      heard.push(msg);
      if (msg.type === 'time') send({ type: 'time', c: msg.c, s: Date.now() });
      if (msg.type === 'who') send({ type: 'who', riders: [], groups: [], total: 0 });
      if (msg.type === 'groupCreate') {
        let p;
        try {
          // Le créateur part de plus loin : sur un runner lent, la page qui se fige au départ de la sortie le fait avant
          // l'annonce du carrefour (250 m), et non pendant le court temps du choix.
          p = await plan(msg.workout, { ftpW: msg.ftpW, massKg: msg.massKg }, leaderSlot === 1 ? 600 : 300);
        } catch (e) {
          heard.push({ type: 'plan-error', message: String(e) });
          return;
        }
        junction = p.junction;
        const members = leaderSlot === 1 ? [{ slot: 1, name: 'Tom L.' }] : [{ slot: 1, name: 'Tom L.' }, { slot: 2, name: 'Lucie' }];
        send({ type: 'groupState', group: { id: 'g1', name: 'Séance', workout: msg.workout, courseId: msg.courseId, t0: Date.now() - p.elapsedMs, members, ftpW: msg.ftpW, massKg: msg.massKg, leader: leaderSlot, routes: [] } });
        if (leaderSlot === 2) {
          // Lucie choisit une route qui n'est pas celle par défaut, un peu après le départ.
          theirChoice = [...Array(p.junction.count).keys()].find((i) => i !== p.junction.selected);
          setTimeout(() => send({ type: 'groupRoute', leg: p.junction.legIndex, index: theirChoice }), 1500);
        }
      }
      if (msg.type === 'groupRoute') send({ type: 'groupRoute', leg: msg.leg, index: msg.index }); // la salle renvoie le choix à tous
    });
  });
  await page.reload({ waitUntil: 'load' });
  await sleep(1500);
  // Le groupe est « en retard » d'un temps calculé pour arriver près du carrefour, selon l'horloge murale : la vue 3D doit être
  // construite avant sa création, sinon le groupe a déjà passé le carrefour quand le panneau s'affiche (runner lent, WebKit).
  await waitForRender(page);

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const shot = (name) => {
    const dir = path.join(ROOT, '.e2e');
    fs.mkdirSync(dir, { recursive: true });
    return screenshot(page, path.join(dir, `route-${name}.png`));
  };
  const waitFor = async (fn, ms = 15_000, arg) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await page.evaluate(fn, arg)) return true;
      await sleep(150);
    }
    return false;
  };
  /** L'état du panneau du carrefour. Exécutée dans la page. */
  const readPanel = () => {
    const panel = document.querySelector('[data-h="junction"]');
    const opts = [...(panel?.querySelectorAll('.hud-junction-opt') ?? [])];
    return {
      hash: location.hash,
      shown: panel ? !panel.hidden : false,
      hint: panel?.querySelector('[data-role="hint"]')?.textContent ?? null,
      disabled: opts.map((b) => b.disabled),
      selected: opts.findIndex((b) => b.classList.contains('on')),
      count: opts.length,
    };
  };
  // Le créateur n'a que 150 m de marche (de l'annonce à la clôture du choix), soit une vingtaine de secondes à l'horloge murale : sur un
  // runner lent (Chromium sous macOS), des allers-retours entre le test et la page suffisent à les perdre. La page relève donc elle-même
  // le panneau et clique une autre route dès qu'il s'ouvre ; le test lit ensuite ce relevé (`window.__atOpen`).
  const chooseWhenAnnounced = () =>
    page.evaluate(`(() => {
      const readPanel = ${readPanel.toString()};
      window.__atOpen = undefined;
      const timer = setInterval(() => {
        const now = readPanel();
        if (!now.shown || !now.count) return;
        clearInterval(timer);
        const opts = [...document.querySelectorAll('[data-h="junction"] .hud-junction-opt')];
        const picked = opts.length > 1 ? opts.findIndex((_, i) => i !== now.selected) : -1;
        if (picked >= 0) opts[picked].click();
        window.__atOpen = { ...now, picked };
      }, 50);
    })()`);
  let fromOpen = false;
  const snap = async (label) => {
    const atOpen = fromOpen ? await page.evaluate(() => window.__atOpen) : undefined;
    fromOpen = false;
    return { label, ...(atOpen ?? { picked: -1, ...(await page.evaluate(readPanel)) }) };
  };
  const steps = new Steps(snap);
  const last = (type) => heard.filter((m) => m.type === type).at(-1);

  // Séance choisie, trainer simulé, puis créer le groupe depuis le panneau.
  await click('connect-sim');
  await waitFor(() => document.getElementById('state')?.textContent === 'Connecté');
  await page.evaluate(() => document.querySelector('[data-wo="sample:sweet-spot"]')?.click());
  await sleep(300);

  async function startGroup(settle = true) {
    await click('home-online-chip');
    await waitFor(() => document.querySelector('[data-o="create"]') && !document.querySelector('[data-o="create"]').disabled);
    await page.evaluate(() => document.querySelector('[data-o="create"]')?.click());
    await waitFor(() => location.hash === '#sortie', 12_000);
    await waitFor(() => {
      const p = document.querySelector('[data-h="junction"]');
      return p && !p.hidden;
    }, 90_000);
    if (settle) await sleep(500);
  }

  // 1. Je suis le créateur : je choisis.
  leaderSlot = 1;
  await chooseWhenAnnounced();
  await startGroup(false);
  await waitFor(() => window.__atOpen, 10_000);
  fromOpen = true;
  let pick = -1;
  await steps.mark('créateur : le carrefour est annoncé, les touches sont ouvertes', (s) => {
    pick = s.picked;
    if (!s.shown) return 'le panneau du carrefour n’est pas affiché';
    if (!/Tu choisis pour le groupe/.test(s.hint ?? '')) return `indication = ${s.hint}`;
    if (s.disabled.some(Boolean)) return `touches grisées : ${s.disabled}`;
  });
  // Pas de capture ici : le groupe avance à l'horloge murale, et une capture sous rendu logiciel dure des secondes (jusqu'à 40 s) ;
  // le choix serait verrouillé (« Choix verrouillé ») avant le clic. La capture se prend après le choix.
  if (!junction) throw new Error('la salle n’a pas reçu la création du groupe : ' + JSON.stringify(heard.map((m) => m.type + (m.message ? ' ' + m.message : ''))) + ' ' + errors.slice(0, 3).join(' | '));
  if (pick < 0) throw new Error('aucune autre route à choisir au carrefour');
  await waitFor((p) => document.querySelectorAll('.hud-junction-opt')[p]?.classList.contains('on'), 8000, pick);
  // La salle a reçu le choix : on l'attend (plus ou moins vite selon la machine et le moteur), au lieu d'une pause fixe.
  for (const t = Date.now(); Date.now() - t < 8000 && last('groupRoute')?.index !== pick; ) await sleep(100);
  await steps.mark('créateur : mon choix est parti à la salle, et me revient', (s) => {
    const sent = last('groupRoute');
    if (!sent || sent.leg !== junction.legIndex || sent.index !== pick) return `salle = ${JSON.stringify(sent)}, attendu leg ${junction.legIndex} option ${pick}`;
    if (s.selected !== pick) return `route retenue = ${s.selected}, attendu ${pick}`;
  });
  await shot('1-createur');
  await click('wo-stop');
  await sleep(600);
  await click('ride-toggle');
  await sleep(600);
  await page.evaluate(() => (location.hash = '#accueil'));
  await sleep(600);
  await page.evaluate(() => document.querySelector('[data-wo="sample:sweet-spot"]')?.click());
  await sleep(300);

  // 2. Lucie est la créatrice : je suis sa route.
  leaderSlot = 2;
  await startGroup();
  await waitFor((c) => document.querySelectorAll('.hud-junction-opt')[c]?.classList.contains('on'), 8000, theirChoice);
  // Pas de pause fixe : le groupe avance à l'horloge murale, et sur une machine lente (mac, sans GPU) 2,5 s de plus suffisent à
  // dépasser le carrefour, panneau refermé. On relève dès que le panneau est dans l'état attendu (4 s au plus).
  for (const t = Date.now(); Date.now() - t < 4000; ) {
    const s = await page.evaluate(readPanel);
    if (s.shown && /Le créateur du groupe choisit/.test(s.hint ?? '') && s.disabled.every(Boolean)) break;
    await sleep(100);
  }
  await steps.mark('suiveur : touches grisées, la route de Lucie est retenue', (s) => {
    if (!s.shown) return 'le panneau du carrefour n’est pas affiché';
    if (!/Le créateur du groupe choisit/.test(s.hint ?? '')) return `indication = ${s.hint}`;
    if (!s.disabled.every(Boolean)) return `touches ouvertes : ${s.disabled}`;
    if (s.selected !== theirChoice) return `route retenue = ${s.selected}, attendu ${theirChoice} (choix de Lucie)`;
  });
  await shot('2-suiveur');
  await click('wo-stop');
  await sleep(500);
  await click('ride-toggle');
  clearInterval(undefined);
  const real = errors.filter((e) => !/Failed to load resource|WebSocket connection/.test(e));
  if (real.length) steps.fail(`erreurs de la page : ${real.slice(0, 3).join(' | ')}`);
  void socket;
  return { trace: { steps: steps.list, heard: heard.map((m) => m.type), junction }, failures: steps.failures };
};
