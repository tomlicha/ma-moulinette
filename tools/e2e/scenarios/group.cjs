'use strict';
// Rouler avec d'autres (docs/design/groupe.md) : sur iPhone 13 en paysage plein écran, avec un compte connecté et une salle
// simulée où Lucie roule devant. Le coureur la suit depuis l'encart (« Suivre »), voit l'écart, est suivi à son tour par Marc
// et le renvoie, arrête, puis apprend que le coureur suivi est parti. Le réglage « me rejoindre » part à la salle.
// Puis une séance de groupe : ce que l'appareil envoie à la salle (distance, heure, vitesse) doit concorder, sans quoi les
// autres voient ce coureur avancer par à-coups. Enfin une balade, créée depuis le panneau « En ligne » : chacun dit sa
// distance, et distancé par Lucie on est aidé.
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, sleep, Steps, newContext, watchErrors, waitForRender, screenshot } = require('../lib.cjs');

const METHODS = { strava: true, dev: false };
const USER = { id: 'u1', displayName: 'Tom L.', nameConfirmed: true };

/** Ce que dit un état envoyé par le client (protocole : un octet de type puis le corps). */
function sentState(buf) {
  return { road: `${buf.readUInt16LE(2)}/${buf[1] & 1}`, edgeRank: buf.readUInt16LE(2), sM: buf.readUInt32LE(6) / 100, forward: !!(buf[1] & 1), tMs: buf.readUInt32LE(10), speedMs: buf.readUInt16LE(14) / 100 };
}

/** Le plus grand écart, en m, entre le chemin annoncé d'un envoi au suivant et celui que donnent vitesse et temps. */
function worstJumpM(states) {
  let worst = 0;
  for (let i = 1; i < states.length; i++) {
    const [a, b] = [states[i - 1], states[i]];
    if (a.road !== b.road) continue;
    const gone = (b.sM - a.sM) * (b.forward ? 1 : -1);
    worst = Math.max(worst, Math.abs(gone - ((a.speedMs + b.speedMs) / 2) * ((b.tMs - a.tMs) / 1000)));
  }
  return worst;
}

/** Un instantané binaire de la salle (protocole : src/infra/net/protocol.ts) avec un seul coureur. */
function snapshot({ slot, edgeRank, forward, sM, speedMs, tMs }) {
  const buf = Buffer.alloc(2 + 20);
  buf[0] = 0x81;
  buf[1] = 1;
  buf.writeUInt16LE(slot, 2);
  buf[4] = (forward ? 1 : 0) | 8; // sens + « en sortie »
  buf.writeUInt16LE(edgeRank, 5);
  buf.writeUInt16LE(0xffff, 7);
  buf.writeUInt32LE(Math.round(sM * 100), 9);
  buf.writeUInt32LE(tMs >>> 0, 13);
  buf.writeUInt16LE(Math.round(speedMs * 100), 17);
  buf.writeUInt16LE(240, 19);
  buf[21] = 90;
  return buf;
}

module.exports = async function group({ playwright, browser, url }) {
  const context = await newContext(browser, {
    ...playwright.devices['iPhone 13 landscape'],
    viewport: { width: 844, height: 390 },
    screen: { width: 844, height: 390 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  // Sans GPU, la page se fige par à-coups : les silences d'une minuterie de 100 ms au-delà d'une seconde, pour le dire.
  await page.addInitScript(() => {
    window.__stalls = [];
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      if (now - last > 1000) window.__stalls.push(Math.round((now - last) / 100) / 10);
      last = now;
    }, 100);
  });
  const errors = [];
  watchErrors(page, errors);
  await page.route('**/api/**', (r) => {
    const name = new URL(r.request().url()).pathname.split('/').pop();
    return r.fulfill({ status: name === 'me' ? 200 : 404, contentType: 'application/json', body: JSON.stringify(name === 'me' ? { user: USER, methods: METHODS } : {}) });
  });

  // Où Lucie roule : sur la route de départ du parcours, 150 m devant le départ (calculé avec le vrai réseau de la page).
  await page.goto(url, { waitUntil: 'load' });
  const start = await page.evaluate(async () => {
    const { COL_DES_ERABLES } = await import('/src/domain/course/courses/col-des-erables.ts');
    const { Journey } = await import('/src/domain/sim/journey.ts');
    const j = new Journey(COL_DES_ERABLES);
    const at = j.locate(0);
    return { edgeRank: [...COL_DES_ERABLES.edges.keys()].indexOf(at.edgeId), edgeId: at.edgeId, forward: at.forward, lengthM: COL_DES_ERABLES.edges.get(at.edgeId).lengthM };
  });
  // La route de départ doit être assez longue pour que Lucie y roule pendant le scénario.
  const aheadM = Math.min(150, start.lengthM / 3);
  const lucieS = (elapsedMs) => Math.min(start.lengthM - 5, aheadM + (elapsedMs / 1000) * 2);
  const toRoadS = (d) => (start.forward ? d : start.lengthM - d); // distance de marche → abscisse sur la route

  // La salle simulée : Lucie (numéro 2) roule à 2 m/s ; elle note ce que le client lui dit.
  const heard = [];
  const sent = [];
  let t0 = Date.now();
  let socket;
  let timer;
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => {
    socket = ws;
    ws.send(JSON.stringify({ type: 'welcome', slot: 1, members: [{ slot: 1, name: 'Tom L.' }, { slot: 2, name: 'Lucie' }] }));
    timer = setInterval(() => {
      const elapsed = Date.now() - t0;
      ws.send(snapshot({ slot: 2, edgeRank: start.edgeRank, forward: start.forward, sM: toRoadS(lucieS(elapsed)), speedMs: 2, tMs: elapsed }));
    }, 250);
    ws.onMessage((m) => {
      if (typeof m !== 'string') return void sent.push(sentState(m));
      if (m === 'ping') return;
      const msg = JSON.parse(m);
      heard.push(msg);
      if (msg.type === 'time') ws.send(JSON.stringify({ type: 'time', c: msg.c, s: Date.now() }));
      // Comme la salle : une balade créée ouvre son groupe, Lucie dedans ; départ dans une seconde.
      if (msg.type === 'groupCreate' && msg.workout.freeRide) {
        const members = [{ slot: 1, name: 'Tom L.' }, { slot: 2, name: 'Lucie' }];
        const group = { id: 'b1', name: 'Balade de Tom L.', workout: msg.workout, courseId: msg.courseId, t0: Date.now() + 1000, members, ftpW: msg.ftpW, massKg: msg.massKg, leader: 1, routes: [] };
        ws.send(JSON.stringify({ type: 'groupState', group }));
      }
      // Comme la salle : la place annoncée est redite à tout le groupe, soi compris.
      if (msg.type === 'groupZone') ws.send(JSON.stringify({ type: 'groupZone', slot: 1, zone: msg.zone }));
      if (msg.type === 'follow' && msg.slot === 2) {
        ws.send(JSON.stringify({ type: 'followStart', slot: 2, name: 'Lucie', pos: { edgeId: start.edgeId, forward: start.forward, s: toRoadS(lucieS(Date.now() - t0)) } }));
      }
    });
    ws.onClose(() => clearInterval(timer));
  });
  await page.reload({ waitUntil: 'load' });
  await sleep(1500);
  // Les coureurs proches viennent de la vue 3D : on l'attend (5 s sous Chromium, plus de 20 s sous WebKit, rendu logiciel),
  // puis Lucie repart de son point de départ pour qu'elle reste « proche ».
  await waitForRender(page);
  t0 = Date.now();

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const shot = (name) => {
    const dir = path.join(ROOT, '.e2e');
    fs.mkdirSync(dir, { recursive: true });
    return screenshot(page, path.join(dir, `group-${name}.png`));
  };
  // La scène 3D n'est redessinée que de loin en loin (voir DrawPacer) : changer la fenêtre efface le canevas et la redessine,
  // pour que la capture montre l'instant présent et non une vieille image.
  // Pas en CI : sans carte graphique, redessiner coûte si cher que les captures sont abandonnées et que le scénario double.
  const redraw = async () => {
    if (process.env.CI) return;
    const size = page.viewportSize();
    await page.setViewportSize({ width: size.width, height: size.height - 2 });
    await sleep(400);
    await page.setViewportSize(size);
    await sleep(1500);
  };
  const snap = (label) =>
    page.evaluate((label) => {
      // La pastille est lue par `textContent` : sur l'accueil, la section Sortie est dessous (porte sur le monde), en
      // `visibility: hidden`, où `innerText` rend une chaîne vide.
      const t = (id) => document.getElementById(id)?.[id === 'crowd' ? 'textContent' : 'innerText']?.replace(/\s+/g, ' ').trim() ?? null;
      const follow = document.getElementById('follow');
      return {
        label,
        crowd: t('crowd'),
        followHidden: follow?.hidden ?? null,
        followText: follow && !follow.hidden ? t('follow') : '',
        followButtons: [...document.querySelectorAll('.rn-follow')].filter((b) => !b.hidden).map((b) => b.getAttribute('aria-label')),
        followedRows: [...document.querySelectorAll('.rn-followed .rn-name')].map((n) => n.textContent),
        joinable: document.getElementById('joinable-select')?.value ?? null,
      };
    }, label);
  const steps = new Steps(snap);
  const waitFor = async (fn, ms = 6000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await page.evaluate(fn)) return true;
      await sleep(150);
    }
    return false;
  };
  const last = (type) => heard.filter((m) => m.type === type).at(-1);

  await steps.mark('salle connectée', { crowd: /1 autre coureur/i, joinable: 'all' });

  // Trainer simulé, sortie libre ; l'encart ouvre sa liste (un toucher), Lucie y a son bouton « Suivre ».
  await click('connect-sim');
  await waitFor(() => document.getElementById('state')?.textContent === 'Connecté');
  await page.evaluate(() => (location.hash = '#sortie'));
  // La sortie démarre seule au premier coup de pédale (le trainer simulé pédale) : un clic sur « Démarrer » l'arrêterait
  // s'il arrivait après la première mesure, puis le récapitulatif et la reprise au pédalage décaleraient tout le reste.
  // Sur une page qui se fige, le premier coup de pédale peut arriver bien après dix secondes.
  if (!(await waitFor(() => document.getElementById('ride-toggle')?.textContent?.trim() === 'Arrêter la sortie', 60_000))) {
    steps.fail('la sortie n’a pas démarré au premier coup de pédale');
  }
  await sleep(2500);
  await page.evaluate(() => document.querySelector('[data-tab="list"]')?.click());
  await waitFor(() => document.querySelector('.rn-follow'));
  await steps.mark('Lucie proche, bouton Suivre', (s) => (s.followButtons.some((b) => /Lucie/.test(b ?? '')) ? undefined : `pas de bouton Suivre pour Lucie : ${JSON.stringify(s.followButtons)}`));
  await shot('1-encart');

  await page.evaluate(() => document.querySelector('.rn-follow')?.click());
  await waitFor(() => /Suit Lucie/.test(document.getElementById('follow')?.innerText ?? ''));
  await steps.mark('Lucie suivie : écart affiché', (s) => {
    if (!/Suit Lucie · [+−]?\d+ m/.test(s.followText)) return `bandeau = ${JSON.stringify(s.followText)}`;
    if (!s.followedRows.includes('Lucie')) return 'la ligne de Lucie n’est pas marquée';
    if (s.followButtons.some((b) => /Lucie/.test(b ?? ''))) return 'Lucie garde son bouton Suivre';
    if (last('follow')?.slot !== 2) return 'la salle n’a pas reçu « follow »';
  });
  await shot('2-suivi');

  // Marc se met à suivre le coureur : le bandeau le dit, « Refuser » renvoie l'ordre à la salle.
  socket.send(JSON.stringify({ type: 'followedBy', slot: 3, name: 'Marc' }));
  await waitFor(() => /Marc te suit/.test(document.getElementById('follow')?.innerText ?? ''));
  await steps.mark('Marc le suit', (s) => (/Marc te suit/.test(s.followText) ? undefined : `bandeau = ${JSON.stringify(s.followText)}`));
  await shot('3-suiveur');
  await page.evaluate(() => [...document.querySelectorAll('.rf-btn')].find((b) => b.textContent === 'Refuser')?.click());
  await sleep(300);
  await steps.mark('Marc renvoyé', (s) => (last('refuse')?.slot === 3 && !/Marc/.test(s.followText) ? undefined : `refuse = ${JSON.stringify(last('refuse'))}, bandeau = ${JSON.stringify(s.followText)}`));

  // Arrêter de suivre.
  await page.evaluate(() => [...document.querySelectorAll('.rf-btn')].find((b) => b.textContent === 'Arrêter')?.click());
  await sleep(300);
  await steps.mark('suivi arrêté', (s) => {
    if (s.followText) return `bandeau = ${JSON.stringify(s.followText)}`;
    if (!last('unfollow')) return 'la salle n’a pas reçu « unfollow »';
    if (!s.followButtons.some((b) => /Lucie/.test(b ?? ''))) return 'Lucie n’a pas retrouvé son bouton Suivre';
  });

  // Elle est partie pendant le suivi : un message le dit, puis il s'efface.
  await page.evaluate(() => document.querySelector('.rn-follow')?.click());
  await waitFor(() => /Suit Lucie/.test(document.getElementById('follow')?.innerText ?? ''));
  socket.send(JSON.stringify({ type: 'followEnd', reason: 'left' }));
  await waitFor(() => /parti/.test(document.getElementById('follow')?.innerText ?? ''));
  await steps.mark('le coureur suivi est parti', (s) => (/Lucie est parti/.test(s.followText) ? undefined : `bandeau = ${JSON.stringify(s.followText)}`));
  await shot('4-fin');

  // Le réglage « me rejoindre » part à la salle.
  await page.evaluate(() => {
    const e = document.getElementById('joinable-select');
    e.value = 'friends';
    e.dispatchEvent(new Event('change'));
  });
  await sleep(300);
  await steps.mark('réglage : mes amis', (s) => (s.joinable === 'friends' && last('joinable')?.who === 'friends' ? undefined : `joinable = ${s.joinable}, salle = ${JSON.stringify(last('joinable'))}`));

  await click('ride-toggle');

  // Séance de groupe : la salle nous met dans un groupe qui part dans une seconde. Palier de récupération : à deux, on y roule
  // côte à côte, sans relais (domain/group/pack.ts), et Lucie reste à la même place tout le scénario.
  await sleep(500);
  socket.send(
    JSON.stringify({
      type: 'groupState',
      group: {
        id: 'g1',
        name: 'Groupe de Lucie',
        workout: { name: 'Palier', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.6, to: 0.6 } }], messages: [{ atS: 0, text: 'Message de séance (test)', durationS: 600 }] },
        courseId: 'erables',
        t0: Date.now() + 1000,
        members: [{ slot: 2, name: 'Lucie' }, { slot: 1, name: 'Tom L.' }],
        ftpW: 250,
        massKg: 75,
        leader: 2,
        routes: [],
      },
    }),
  );
  // Lucie annonce désormais ma position avec 8 m de retard : la vue la garde à ma hauteur.
  clearInterval(timer);
  timer = setInterval(() => {
    const me = sent.at(-1);
    if (me) socket.send(snapshot({ slot: 2, edgeRank: me.edgeRank, forward: me.forward, sM: Math.max(0, me.sM + (me.forward ? -8 : 8)), speedMs: me.speedMs, tMs: Date.now() - t0 }));
  }, 250);
  await sleep(6000); // départ, puis le temps de prendre de la vitesse
  sent.length = 0;
  // Au moins 4 s d'envois, et assez d'états en roulant pour juger : une page figée par à-coups en envoie peu en 4 s.
  const since = Date.now();
  const enough = () => Date.now() - since >= 4000 && sent.filter((s) => s.speedMs > 2).length >= 5;
  while (!enough() && Date.now() - since < 60_000) await sleep(250);
  const moving = sent.filter((s) => s.speedMs > 2);
  const stalls = await page.evaluate(() => window.__stalls);
  console.log(`  (group : ${moving.length} états en roulant en ${Math.round((Date.now() - since) / 1000)} s ; page figée ${stalls.length} fois, au plus ${Math.max(0, ...stalls)} s)`);
  // Le journal de la page dit pourquoi le groupe n'est pas parti (« sortie (busy) », « sortie (manual) »…).
  const journal = await page.evaluate(() => (document.getElementById('log')?.textContent ?? '').split('\n').filter((l) => /groupe|sortie|récap/i.test(l)).slice(-12).join(' | '));
  await steps.mark('séance de groupe : position envoyée sans à-coups', () => {
    if (moving.length < 5) return `${moving.length} état(s) envoyé(s) en roulant : le groupe n'est pas parti ; journal : ${journal}`;
    const worst = worstJumpM(moving);
    if (worst > 0.25) return `la position saute de ${worst.toFixed(2)} m d'un envoi à l'autre`;
  });
  await page.evaluate(() => document.querySelector('[data-tab="list"]')?.click());
  await waitFor(() => [...document.querySelectorAll('.rn-row')].some((r) => /Lucie/.test(r.textContent)));
  const gap = await page.evaluate(() => [...document.querySelectorAll('.rn-row')].find((r) => /Lucie/.test(r.textContent))?.querySelector('.rn-gap')?.textContent ?? null);
  await steps.mark('séance de groupe : Lucie à ma hauteur malgré son retard', () => (gap === '0 m' ? undefined : `écart affiché à Lucie : ${JSON.stringify(gap)}`));
  await shot('5-groupe');

  // Lucie mène la séance : son nom porte la couronne, et tant qu'elle roule avec nous aucun chevron ne la cherche.
  // Le récapitulatif de la sortie libre arrêtée plus haut est resté ouvert : le fermer pour voir la route sur les captures.
  await page.evaluate(() => document.getElementById('recap')?.close());
  const leader = () =>
    page.evaluate(() => {
      const beacon = document.querySelector('.leader-beacon');
      const box = (e) => e.getBoundingClientRect();
      const shown = !!beacon && !beacon.hidden;
      const hits = [];
      let inside = true;
      if (shown) {
        const a = box(beacon.querySelector('.leader-beacon-arrow'));
        // Le chevron tourne dans un carré de 56 px : on juge son cœur, pas les coins vides du carré tourné.
        const core = { left: a.left + a.width / 2 - 20, right: a.left + a.width / 2 + 20, top: a.top + a.height / 2 - 20, bottom: a.top + a.height / 2 + 20 };
        for (const r of [core, box(beacon.querySelector('.leader-beacon-label'))]) {
          if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) inside = false;
          for (const panel of document.querySelectorAll('#hud .hud-p, #near, #crowd, #click-lost, #ride-menu-open, #ride-quick, #ride-gears')) {
            const p = box(panel);
            if (p.width && p.height && r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top) hits.push(panel.id || panel.className);
          }
        }
      }
      return { tag: document.querySelector('.rider-tag.leader')?.textContent ?? null, shown, text: shown ? beacon.textContent : '', inside, hits };
    });
  await waitFor(() => !!document.querySelector('.rider-tag.leader'), 20000);
  const near = await leader();
  await steps.mark('séance de groupe : le nom du meneur porte la couronne, sans chevron', () =>
    /Lucie/.test(near.tag ?? '') && !near.shown ? undefined : `meneur en vue : ${JSON.stringify(near)}`,
  );
  await redraw();
  await shot('7-meneur-en-vue');

  // Mes jambes me placent : au-dessus de la consigne, je passe devant ; revenu dessus, je rentre dedans. Le trainer simulé
  // suit l'ERG : monter l'intensité de 6 %, c'est pousser 6 % de plus que la séance écrite.
  const inZone = async (zone) => {
    const t = Date.now();
    const shown = () => page.evaluate(() => document.querySelector('canvas[data-zone]')?.dataset.zone ?? null);
    while (((await shown()) !== zone || last('groupZone')?.zone !== zone) && Date.now() - t < 120_000) await sleep(500);
    return { shown: await shown(), heard: last('groupZone')?.zone ?? null };
  };
  const intensity = async (id) => {
    for (let i = 0; i < 6; i++) await click(id);
  };
  await intensity('wo-harder');
  const front = await inZone('front');
  await steps.mark('séance de groupe : au-dessus de la consigne, je passe devant', () =>
    front.shown === 'front' && front.heard === 'front' ? undefined : `place : ${JSON.stringify(front)}`,
  );
  await redraw();
  await shot('7b-devant');
  await intensity('wo-easier');
  const again = await inZone('pack');
  await steps.mark('séance de groupe : revenu à la consigne, je rentre dans le peloton', () =>
    again.shown === 'pack' && again.heard === 'pack' ? undefined : `place : ${JSON.stringify(again)}`,
  );

  // Lucie s'arrête là : au-delà de 30 m elle n'est plus dessinée à côté de nous, le chevron la montre derrière.
  const stop = sent.at(-1);
  clearInterval(timer);
  timer = setInterval(() => socket.send(snapshot({ slot: 2, edgeRank: stop.edgeRank, forward: stop.forward, sM: stop.sM, speedMs: 0, tMs: Date.now() - t0 })), 250);
  // L'écart de la liste doit avoir bougé aussi : après une capture qui fige la page, la position de Lucie date, et un chevron
  // paraît un instant alors qu'elle est encore à côté de nous. La liste peut mentir en même temps que lui : on n'en croit que ce
  // qui tient huit relevés de suite (un gel de la page n'en compte qu'un).
  for (let held = 0, t = Date.now(); held < 8 && Date.now() - t < 60000; await sleep(150)) {
    const apart = await page.evaluate(() => {
      const row = [...document.querySelectorAll('.rn-row')].find((r) => /Lucie/.test(r.textContent));
      return document.querySelector('.leader-beacon')?.hidden === false && row?.querySelector('.rn-gap')?.textContent !== '0 m';
    });
    held = apart ? held + 1 : 0;
  }
  await sleep(700); // le chevron glisse jusqu'à sa place, les panneaux sont remesurés
  const away = await leader();
  await steps.mark('séance de groupe : meneur séparé, un chevron le montre hors des panneaux', () => {
    if (!away.shown || !/Lucie\s*\d+([,.]\d+)? k?m/.test(away.text)) return `chevron : ${JSON.stringify(away)}`;
    if (!away.inside) return 'le chevron ou son nom dépasse de l’écran';
    if (away.hits.length) return `le chevron recouvre : ${away.hits.join(', ')}`;
  });
  await redraw();
  await shot('8-meneur-hors-champ');

  // Puis loin devant (non dessinée), un message de séance affiché : le chevron monte sans couvrir de panneau.
  clearInterval(timer);
  timer = setInterval(() => {
    const me = sent.at(-1);
    socket.send(snapshot({ slot: 2, edgeRank: me.edgeRank, forward: me.forward, sM: me.sM + (me.forward ? 400 : -400), speedMs: me.speedMs, tMs: Date.now() - t0 }));
  }, 250);
  await waitFor(() => /[34]\d\d\s*m/.test(document.querySelector('.leader-beacon:not([hidden])')?.textContent ?? ''), 30000);
  await sleep(700);
  const ahead = await leader();
  const message = await page.evaluate(() => document.querySelector('#hud .hud-message')?.getBoundingClientRect().height ?? 0);
  await steps.mark('séance de groupe : meneur loin devant, le chevron évite le message et la puissance', () => {
    if (!message) return 'le message de séance n’est pas affiché';
    if (!ahead.shown || !/Lucie\s*[34]\d\d\s*m/.test(ahead.text)) return `chevron : ${JSON.stringify(ahead)}`;
    if (!ahead.inside) return 'le chevron ou son nom dépasse de l’écran';
    if (ahead.hits.length) return `le chevron recouvre : ${ahead.hits.join(', ')}`;
  });
  await redraw();
  await shot('9-meneur-devant');

  // Compte de développement : trois coureurs virtuels rejoignent le peloton depuis le menu de la sortie.
  await page.evaluate(() => {
    const e = document.getElementById('virtual');
    e.value = '3';
    e.dispatchEvent(new Event('input'));
  });
  const virtuals = () => [...document.querySelectorAll('.rn-row .rn-name')].filter((n) => /Virtuel/.test(n.textContent)).length;
  await waitFor(() => [...document.querySelectorAll('.rn-row .rn-name')].filter((n) => /Virtuel/.test(n.textContent)).length === 3);
  const count = await page.evaluate(virtuals);
  const hidden = await page.evaluate(() => document.getElementById('virtual-row')?.hidden);
  await steps.mark('trois coureurs virtuels rejoignent la séance', () => (!hidden && count === 3 ? undefined : `${count} virtuel(s) dans l'encart, réglage caché : ${hidden}`));
  await shot('6-virtuels');

  // À quatre, le peloton tient sur deux rangs et tourne toutes les 30 s : quand du monde passe derrière, la caméra recule
  // (`data-chase` sur le canevas, en m).
  const chaseIs = (min, max) => page.evaluate(([min, max]) => {
    const v = Number(document.querySelector('canvas[data-chase]')?.dataset.chase);
    return v >= min && v <= max;
  }, [min, max]);
  const until = async (fn, ms) => {
    for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (await fn()) return true;
    return false;
  };
  const chase = () => page.evaluate(() => document.querySelector('canvas[data-chase]')?.dataset.chase ?? null);
  const pulled = await until(() => chaseIs(5.5, 6), 120_000);
  const pulledAt = await chase();
  await steps.mark('peloton : la caméra recule quand du monde est derrière', () => (pulled ? undefined : `caméra à ${pulledAt} m`));
  await shot('10-peloton-recul');
  await page.evaluate(() => {
    const e = document.getElementById('virtual');
    e.value = '0';
    e.dispatchEvent(new Event('input'));
  });
  const back = await until(() => chaseIs(4.4, 4.4), 60_000);
  const backAt = await chase();
  await steps.mark('seul de nouveau : la caméra revient', () => (back ? undefined : `caméra à ${backAt} m`));
  await click('ride-toggle');
  clearInterval(timer);

  // Balade de groupe : créée depuis le panneau « En ligne », sans séance ni ERG ; Lucie reste 80 m devant.
  await sleep(500);
  await page.evaluate(() => document.getElementById('recap')?.close());
  await click('home-online-chip');
  await waitFor(() => document.querySelector('[data-o="create"]')?.disabled === false && !!document.querySelector('[data-o="workout"] option[value="balade:1800"]'));
  await page.evaluate(() => {
    const e = document.querySelector('[data-o="workout"]');
    e.value = 'balade:1800';
    e.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('[data-o="create"]')?.click();
  });
  timer = setInterval(() => {
    const mine = last('groupDistance')?.distanceM ?? 0;
    socket.send(JSON.stringify({ type: 'groupDistance', slot: 2, distanceM: mine + 80, pedalling: true }));
  }, 500);
  await waitFor(() => /Balade · 2 · .*Aide \+/.test(document.getElementById('crowd')?.textContent ?? ''), 30_000);
  await steps.mark('balade : distancé, je suis aidé et la pastille le dit', (s) => {
    const created = last('groupCreate');
    if (created?.workout?.freeRide !== true) return `groupCreate = ${JSON.stringify(created)}`;
    if (!/Balade · 2 · −\d+ m · Aide \+\d+ %/.test(s.crowd ?? '')) return `pastille = ${s.crowd}`;
    const said = last('groupDistance');
    if (!(said?.distanceM > 0) || said.pedalling !== true) return `la salle a reçu : ${JSON.stringify(said)}`;
  });
  await page.evaluate(() => document.getElementById('online-panel')?.close());
  await redraw();
  await shot('11-balade');
  await click('home-online-chip');
  await waitFor(() => document.querySelector('[data-o="lobby"]')?.hidden === false);
  const left = heard.filter((m) => m.type === 'groupLeave').length;
  await page.evaluate(() => document.querySelector('[data-o="leave"]')?.click());
  await waitFor(() => !/Balade/.test(document.getElementById('crowd')?.textContent ?? ''));
  await steps.mark('balade quittée : la pastille redit la salle', (s) => {
    if (/Balade/.test(s.crowd ?? '')) return `pastille = ${s.crowd}`;
    if (heard.filter((m) => m.type === 'groupLeave').length !== left + 1) return 'la salle n’a pas reçu « groupLeave »';
  });
  clearInterval(timer);
  await page.evaluate(() => document.getElementById('online-panel')?.close());
  await click('ride-toggle');
  // Bruit attendu : la synchronisation du compte (404 de la maquette) et la première connexion, avant la salle simulée.
  const real = errors.filter((e) => !/Failed to load resource|WebSocket connection/.test(e));
  if (real.length) steps.fail(`erreurs de la page : ${real.slice(0, 3).join(' | ')}`);
  return { trace: { steps: steps.list, heard }, failures: steps.failures };
};
