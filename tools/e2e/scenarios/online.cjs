'use strict';
// Rouler avec d'autres, côté accueil (docs/design/groupe.md) : sur iPhone 13 en paysage plein écran, compte connecté, salle
// simulée. La pastille « En ligne », le panneau (coureurs, recherche, groupes), les amis et leur invitation, rejoindre un
// coureur en sortie, créer une séance de groupe, la salle d'attente, s'échauffer, la pastille du départ, « Partir
// maintenant », la bascule, la séance verrouillée (ni pause ni palier), quitter le groupe ; puis une séance de groupe courte
// menée au bout : on continue en solo, et le bilan puis la route le disent.
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, sleep, Steps, newContext, watchErrors, waitForRender, screenshot } = require('../lib.cjs');

const USER = { id: 'u1', displayName: 'Tom L.', nameConfirmed: true };
const METHODS = { strava: true, dev: false };

module.exports = async function online({ playwright, browser, url }) {
  const context = await newContext(browser, {
    ...playwright.devices['iPhone 13 landscape'],
    viewport: { width: 844, height: 390 },
    screen: { width: 844, height: 390 },
  });
  // DIAGNOSTIC (branche jetable)
  await context.addInitScript(() => {
    const t0 = performance.now(); const log = (window.__diag = []);
    const say = (...a) => log.push(Math.round(performance.now() - t0) + ' ' + a.join(' '));
    const n = (e) => (e && e.nodeType === 1 ? e.tagName + '#' + e.id + '.' + (e.getAttribute('class') ?? '') + (e.dataset?.o ? '[' + e.dataset.o + ']' : '') : String(e));
    const P = HTMLDialogElement.prototype;
    for (const k of ['showModal', 'show', 'close']) { const f = P[k]; P[k] = function (...a) { say(k, n(this), 'open=' + this.open, new Error().stack.split('\n').slice(1, 7).map((l) => l.replace(/http:..127.0.0.1:\d+/, '')).join(' < ')); try { return f.apply(this, a); } catch (e) { say('LEVE', e); throw e; } }; }
    for (const k of ['mousedown', 'mouseup', 'click', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'keydown']) addEventListener(k, (e) => say(k, n(e.target), e.clientX + ',' + e.clientY, 'vrai=' + e.isTrusted), true);
    for (const k of ['close', 'cancel']) document.addEventListener(k, (e) => say('evt ' + k, n(e.target)), true);
    addEventListener('hashchange', () => say('hash', location.hash));
    addEventListener('error', (e) => say('ERREUR', e.message)); addEventListener('unhandledrejection', (e) => say('REJET', e.reason));
    let last = performance.now(); setInterval(() => { const t = performance.now(); if (t - last > 800) say('fige', Math.round(t - last)); last = t; }, 100);
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  watchErrors(page, errors);
  // Le serveur de comptes simulé, avec ses amis (`/api/friends`, src/server/friends.ts) : ils se gardent d'un appel à l'autre.
  const knownNames = { 'u-lucie': 'Lucie', 'u-marc': 'Marc' };
  let friendIds = [];
  const friendPosts = [];
  await page.route('**/api/**', (r) => {
    const name = new URL(r.request().url()).pathname.split('/').pop();
    if (name === 'friends') {
      if (r.request().method() === 'POST') {
        const body = JSON.parse(r.request().postData() || '{}');
        friendPosts.push(body);
        if (body.add && knownNames[body.add] && !friendIds.includes(body.add)) friendIds.push(body.add);
        if (body.remove) friendIds = friendIds.filter((id) => id !== body.remove);
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ friends: friendIds.map((id) => ({ id, name: knownNames[id] })) }) });
    }
    return r.fulfill({ status: name === 'me' ? 200 : 404, contentType: 'application/json', body: JSON.stringify(name === 'me' ? { user: USER, methods: METHODS } : {}) });
  });

  // La route de départ du vrai réseau : Lucie y roule devant le départ.
  await page.goto(url, { waitUntil: 'load' });
  const start = await page.evaluate(async () => {
    const { COL_DES_ERABLES } = await import('/src/domain/course/courses/col-des-erables.ts');
    const { Journey } = await import('/src/domain/sim/journey.ts');
    const at = new Journey(COL_DES_ERABLES).locate(0);
    return { edgeRank: [...COL_DES_ERABLES.edges.keys()].indexOf(at.edgeId), edgeId: at.edgeId, forward: at.forward, lengthM: COL_DES_ERABLES.edges.get(at.edgeId).lengthM };
  });
  const aheadM = Math.min(150, start.lengthM / 3);
  const toRoadS = (d) => (start.forward ? d : start.lengthM - d);
  const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

  // La salle simulée : Lucie roule (numéro 2), Marc est au repos (numéro 3), un groupe est déjà ouvert.
  const heard = [];
  const t0 = Date.now();
  let socket;
  let timer;
  /** La dernière liste d'amis que la page a dite à la salle. */
  let friendsSaid;
  const riders = [
    { slot: 2, name: 'Lucie', riding: true, uid: 'u-lucie', open: true },
    { slot: 3, name: 'Marc', riding: false, uid: 'u-marc', open: true },
  ];
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => {
    socket = ws;
    ws.send(JSON.stringify({ type: 'welcome', slot: 1, members: [{ slot: 1, name: 'Tom L.' }, ...riders.map(({ slot, name }) => ({ slot, name }))] }));
    timer = setInterval(() => {
      const buf = Buffer.alloc(22);
      buf[0] = 0x81;
      buf[1] = 1;
      buf.writeUInt16LE(2, 2);
      buf[4] = (start.forward ? 1 : 0) | 8;
      buf.writeUInt16LE(start.edgeRank, 5);
      buf.writeUInt16LE(0xffff, 7);
      // Bornée au bout de la route : le scénario peut durer (vue 3D d'un runner sans GPU).
      buf.writeUInt32LE(Math.round(toRoadS(Math.min(start.lengthM - 5, aheadM + ((Date.now() - t0) / 1000) * 4)) * 100), 9);
      buf.writeUInt32LE((Date.now() - t0) >>> 0, 13);
      buf.writeUInt16LE(400, 17);
      buf.writeUInt16LE(230, 19);
      buf[21] = 90;
      ws.send(buf);
    }, 250);
    ws.onClose(() => clearInterval(timer));
    ws.onMessage((raw) => {
      if (typeof raw !== 'string' || raw === 'ping') return;
      const msg = JSON.parse(raw);
      heard.push(msg);
      const send = (m) => ws.send(JSON.stringify(m));
      if (msg.type === 'time') send({ type: 'time', c: msg.c, s: Date.now() });
      if (msg.type === 'friends') {
        friendsSaid = msg.ids;
        // Comme la salle : qui a ajouté le créateur en ami (ici Marc) apprend qu'il ouvre une séance.
        if (msg.ids.includes('u-marc')) send({ type: 'groupInvite', id: 'g8', name: 'Marc', workoutName: 'Sweet spot', t0: Date.now() + 120_000 });
      }
      if (msg.type === 'who') {
        const q = fold(msg.q ?? '');
        send({
          type: 'who',
          // Comme la salle : mes amis d'abord (la page renvoie sa liste avec `friends`), puis par ordre de la liste.
          riders: riders
            .filter((r) => !q || fold(r.name).includes(q))
            .map((r) => ({ ...r, friend: (friendsSaid ?? []).includes(r.uid) }))
            .sort((a, b) => Number(b.friend) - Number(a.friend)),
          groups: [{ id: 'g9', name: 'Séance de Lucie', workoutName: 'Sweet spot', courseId: 'col', t0: Date.now() + 120_000, durationS: 1500, count: 1 }],
          total: riders.length,
        });
      }
      if (msg.type === 'follow' && msg.slot === 2) {
        send({ type: 'followStart', slot: 2, name: 'Lucie', pos: { edgeId: start.edgeId, forward: start.forward, s: toRoadS(aheadM) } });
      }
      if (msg.type === 'groupCreate') {
        // Comme la salle : le départ dans le délai demandé (des minutes) ; « Partir maintenant » l'avancera.
        send({ type: 'groupState', group: { id: 'g1', name: 'Séance de Tom L.', workout: msg.workout, courseId: msg.courseId, t0: Date.now() + msg.startInS * 1000, members: [{ slot: 1, name: 'Tom L.' }], ftpW: msg.ftpW, massKg: msg.massKg, leader: 1, routes: [] } });
        setTimeout(() => send({ type: 'groupMembers', id: 'g1', leader: 1, members: [{ slot: 1, name: 'Tom L.' }, { slot: 2, name: 'Lucie' }] }), 1000);
      }
      if (msg.type === 'groupStartNow') send({ type: 'groupTime', id: 'g1', t0: Date.now() + 10_000 });
    });
  });
  const step = { type: 'steady', durationS: 30, power: 0.6 };
  await page.evaluate((library) => {
    localStorage.setItem('mamoulinette.workouts', JSON.stringify(library));
    // Avec une bibliothèque on passe pour un habitué : sans repère de lecture, la carte des nouveautés couvrirait l'écran.
    for (const mark of ['announced', 'read']) localStorage.setItem(`mamoulinette.whatsnew.${mark}`, '9999-12-31');
  }, [{ id: 'courte', name: 'courte', updatedAt: 1, blocks: [step] }]);
  await page.reload({ waitUntil: 'load' });
  await sleep(1500);

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const shot = (name) => {
    const dir = path.join(ROOT, '.e2e');
    fs.mkdirSync(dir, { recursive: true });
    return screenshot(page, path.join(dir, `online-${name}.png`));
  };
  // Large : un runner sans GPU se fige plusieurs secondes ; l'attente rend la main dès que l'état est là.
  // Un clic ne rend la main qu'une fois la page dégelée : la première image de la route, dessinée sans GPU en haute densité, la
  // fige jusqu'à 25 s sur les runners les plus lents, davantage avec la route qui se cabre.
  const CLICK_MS = 30_000;
  const waitFor = async (fn, ms = 30_000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await page.evaluate(fn)) return true;
      await sleep(150);
    }
    return false;
  };
  const last = (type) => heard.filter((m) => m.type === type).at(-1);
  const snap = (label) =>
    page.evaluate((label) => {
      const t = (sel) => document.querySelector(sel)?.innerText?.replace(/\s+/g, ' ').trim() ?? null;
      const chip = document.getElementById('home-online-chip');
      const panel = document.getElementById('online-panel');
      // `#group-pill`, `#group-countdown` et `#group-invite` n'existent qu'une fois le lot du groupe chargé.
      const shown = (id) => {
        const e = document.getElementById(id);
        return e && !e.hidden ? e.textContent.replace(/\s+/g, ' ').trim() : null;
      };
      return {
        label,
        hash: location.hash,
        chipHidden: chip?.hidden ?? null,
        chipCount: chip?.querySelector('.online-count')?.textContent ?? null,
        panelOpen: panel?.open ?? false,
        riders: [...document.querySelectorAll('[data-o="riders"] .op-who')].map((n) => n.textContent),
        joinRiders: [...document.querySelectorAll('[data-o="riders"] .op-btn')].map((b) => b.getAttribute('aria-label')),
        stars: [...document.querySelectorAll('[data-o="riders"] .op-star')].map((b) => b.getAttribute('aria-pressed')),
        notice: t('[data-o="notice"]:not([hidden])'),
        groups: [...document.querySelectorAll('[data-o="groups"] .op-group')].map((n) => n.innerText.replace(/\s+/g, ' ').trim()),
        block: t('[data-o="block"]:not([hidden])'),
        lobbyHidden: document.querySelector('[data-o="lobby"]')?.hidden ?? null,
        // `textContent` : les capitales viennent du CSS, `innerText` les rendrait.
        lobbyCount: document.querySelector('[data-o="lobby-count"]')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
        lobbyMembers: [...document.querySelectorAll('[data-o="lobby-members"] .op-who')].map((n) => n.textContent),
        pedals: document.querySelectorAll('[data-o="lobby-members"] .op-pedals').length,
        nowHidden: document.querySelector('[data-o="now"]')?.hidden ?? null,
        warmupHidden: document.querySelector('[data-o="warmup"]')?.hidden ?? null,
        invite: shown('group-invite'),
        departPill: shown('group-pill'),
        departCount: shown('group-countdown'),
        countsSeen: window.__counts ?? [],
        rideLabel: document.getElementById('ride-toggle')?.textContent.trim() ?? null,
        workoutShown: document.getElementById('wo-stop')?.hidden === false,
        recapOpen: document.getElementById('recap')?.open ?? false,
        // Un départ manqué se dit dans le panneau, sur la sortie et dans le journal (qui, lui, le garde).
        missed: ['[data-o="notice"]', '#follow', '#log'].some((sel) => /Départ manqué|départ impossible/.test(document.querySelector(sel)?.textContent ?? '')),
        picks: ['workout', 'course'].map((k) => document.querySelector(`[data-o="${k}"]`)?.value).join(),
        homeChoice: document.querySelector('[data-wo][aria-pressed="true"]')?.dataset.wo ?? null,
        createDisabled: document.querySelector('[data-o="create"]')?.disabled ?? null,
        crowd: t('#crowd'),
        stopLabel: document.getElementById('wo-stop')?.textContent ?? null,
        pauseHidden: document.getElementById('wo-pause')?.hidden ?? null,
        skipHidden: document.getElementById('wo-skip')?.hidden ?? null,
        follow: t('#follow'),
      };
    }, label);
  const steps = new Steps(snap);

  await waitFor(() => document.getElementById('home-online-chip')?.hidden === false);
  await steps.mark('pastille « En ligne » : deux autres coureurs', { chipHidden: false, chipCount: '2' });
  await shot('0-accueil');

  // Sans trainer, rejoindre est bloqué avec la raison dite.
  await click('home-online-chip');
  await waitFor(() => document.querySelectorAll('[data-o="riders"] .op-who').length === 2);
  await steps.mark('panneau ouvert, sans trainer', (s) => {
    if (!s.panelOpen) return 'le panneau est fermé';
    if (s.riders.join() !== 'Lucie,Marc') return `coureurs = ${s.riders}`;
    if (!/home trainer/.test(s.block ?? '')) return `raison = ${s.block}`;
    if (!/Sweet spot · Col des Érables · 25 min · départ dans/.test(s.groups[0] ?? '')) return `groupe = ${s.groups[0]}`;
    if (s.joinRiders.length !== 1) return `un seul « Rejoindre » attendu (Lucie roule, Marc non) : ${s.joinRiders}`;
  });
  await shot('1-panneau');

  // La recherche ne tient compte ni des accents ni des majuscules.
  await page.fill('[data-o="q"]', 'MAR');
  await waitFor(() => document.querySelectorAll('[data-o="riders"] .op-who').length === 1);
  await steps.mark('recherche « MAR »', (s) => (s.riders.join() === 'Marc' ? undefined : `coureurs = ${s.riders}`));
  await page.fill('[data-o="q"]', '');
  await waitFor(() => document.querySelectorAll('[data-o="riders"] .op-who').length === 2);

  // Ajouter Marc en ami (l'étoile) : il passe en tête, le serveur de comptes et la salle le savent. À sens unique : rien d'autre.
  await steps.mark('avant les amis : aucun ami, étoiles vides', (s) => (s.stars.join() === 'false,false' ? undefined : `étoiles = ${s.stars}`));
  await page.evaluate(() => [...document.querySelectorAll('[data-o="riders"] .op-star')][1]?.click());
  // L'invitation s'efface au bout de 20 s : on la relève dès qu'elle paraît.
  await page.waitForSelector('#group-invite:not([hidden])', { state: 'attached', timeout: 15_000 }).catch(() => {});
  await steps.mark('invitation : Marc, mon ami, ouvre une séance', (s) => (/^Marc ouvre une séance ?Rejoindre$/.test(s.invite ?? '') ? undefined : `invitation = ${s.invite}`));
  await waitFor(() => document.querySelector('[data-o="riders"] .op-who')?.textContent === 'Marc');
  await sleep(400);
  await steps.mark('Marc ajouté en ami : en tête, étoile pleine', (s) => {
    if (s.riders.join() !== 'Marc,Lucie') return `ordre = ${s.riders}`;
    if (s.stars.join() !== 'true,false') return `étoiles = ${s.stars}`;
    if (JSON.stringify(friendPosts) !== JSON.stringify([{ add: 'u-marc' }])) return `serveur de comptes = ${JSON.stringify(friendPosts)}`;
    if (JSON.stringify(friendsSaid) !== JSON.stringify(['u-marc'])) return `salle = ${JSON.stringify(friendsSaid)}`;
  });
  await shot('1b-amis');
  // Le retirer : il reprend sa place. Si la liste a été rafraîchie pendant qu'il était ami, la salle l'a renvoyé en tête : il
  // n'en redescend qu'au rafraîchissement suivant (toutes les 5 s), l'étoile, elle, se vide tout de suite.
  await page.evaluate(() => document.querySelector('[data-o="riders"] .op-star')?.click());
  await waitFor(() => document.querySelector('[data-o="riders"] .op-who')?.textContent === 'Lucie');
  await sleep(400);
  await steps.mark('Marc retiré des amis', (s) => {
    if (s.riders.join() !== 'Lucie,Marc' || s.stars.join() !== 'false,false') return `ordre = ${s.riders}, étoiles = ${s.stars}`;
    if (JSON.stringify(friendPosts.at(-1)) !== JSON.stringify({ remove: 'u-marc' })) return `serveur de comptes = ${JSON.stringify(friendPosts)}`;
    if (JSON.stringify(friendsSaid) !== '[]') return `salle = ${JSON.stringify(friendsSaid)}`;
  });
  await page.evaluate(() => document.querySelector('.op-close')?.click());
  await sleep(300);

  // Trainer simulé : « Rejoindre » Lucie ouvre la sortie, 10 m derrière elle.
  await click('connect-sim');
  await waitFor(() => document.getElementById('state')?.textContent === 'Connecté');
  await click('home-online-chip');
  await waitFor(() => document.querySelector('[data-o="riders"] .op-btn') && !document.querySelector('[data-o="riders"] .op-btn').disabled);
  await steps.mark('panneau ouvert, trainer connecté', (s) => (s.block ? `raison = ${s.block}` : undefined));
  await page.evaluate(() => document.querySelector('[data-o="riders"] .op-btn')?.click());
  await waitFor(() => location.hash === '#sortie');
  await sleep(2500);
  await steps.mark('Lucie rejointe : la sortie est ouverte et suit Lucie', (s) => {
    if (s.hash !== '#sortie') return `écran = ${s.hash}`;
    if (!/Suit Lucie/.test(s.follow ?? '')) return `suivi = ${JSON.stringify(s.follow)}`;
    if (last('follow')?.slot !== 2) return 'la salle n’a pas reçu « follow »';
  });
  await shot('2-rejoint');
  await click('ride-toggle'); // arrête la sortie
  await sleep(500);
  await page.evaluate(() => (location.hash = '#accueil'));
  await sleep(500);

  // Une autre séance que celle du groupe reste choisie sur l'accueil : ni l'échauffement ni la fin du groupe ne la lancent.
  await page.evaluate(() => document.querySelector('[data-wo="sample:decouverte"]')?.click());

  // Créée en groupe depuis le panneau, avec sa propre séance : salle d'attente, départ commun.
  await click('home-online-chip');
  await waitFor(() => !document.querySelector('[data-o="create"]')?.disabled);
  await page.selectOption('[data-o="workout"]', 'sample:sweet-spot');
  await page.selectOption('[data-o="course"]', 'col');
  await sleep(1300); // le panneau se rafraîchit chaque seconde : le choix doit tenir
  await steps.mark('créer : séance et parcours choisis dans le panneau', (s) => {
    if (s.picks !== 'sample:sweet-spot,col' || s.createDisabled) return `choix = ${s.picks}, bouton désactivé = ${s.createDisabled}`;
    if (s.homeChoice !== 'sample:decouverte') return `l’accueil a changé de séance : ${s.homeChoice}`;
  });
  await page.evaluate(() => document.querySelector('[data-o="create"]')?.click());
  await waitFor(() => document.querySelectorAll('[data-o="lobby-members"] .op-who').length === 2 && document.querySelectorAll('[data-o="lobby-members"] .op-pedals').length === 1);
  await steps.mark('salle d’attente', (s) => {
    if (s.lobbyHidden !== false) return 'la salle d’attente est cachée';
    if (!/Départ dans ?\d+:\d\d/.test(s.lobbyCount ?? '')) return `décompte = ${s.lobbyCount}`;
    if (s.lobbyMembers.join() !== 'Tom L.,Lucie') return `membres = ${s.lobbyMembers}`;
    if (s.pedals !== 1) return `un seul coureur pédale (Lucie) : ${s.pedals}`;
    if (s.nowHidden !== false) return '« Partir maintenant » est caché au créateur';
    if (s.warmupHidden !== false) return '« S’échauffer » est caché';
    if (s.invite) return `invitation encore affichée dans un groupe : ${s.invite}`;
    const created = last('groupCreate');
    if (!/sweet spot/i.test(created?.workout?.name ?? '') || created?.courseId !== 'col') return `création = ${JSON.stringify(created && { w: created.workout?.name, c: created.courseId })}`;
  });
  await shot('3-attente');

  // « S'échauffer » : une sortie libre sur le parcours du groupe, pas la séance choisie ; la pastille garde le décompte.
  // La vue 3D d'abord : sa construction fige la page d'un runner sans GPU, et la suite suit l'horloge réelle.
  await waitForRender(page);
  await page.click('[data-o="warmup"]', { timeout: CLICK_MS });
  await waitFor(() => location.hash === '#sortie' && document.getElementById('group-pill')?.hidden === false && document.getElementById('ride-toggle')?.textContent.trim() === 'Arrêter la sortie');
  await steps.mark('échauffement : sortie libre et pastille du départ', (s) => {
    if (s.hash !== '#sortie') return `écran = ${s.hash}`;
    if (s.panelOpen) return 'le panneau est resté ouvert';
    if (!/^Départ \d+:\d\d · 2 coureurs$/.test(s.departPill ?? '')) return `pastille du départ = ${s.departPill}`;
    if (s.rideLabel !== 'Arrêter la sortie') return `la sortie n’est pas lancée : ${s.rideLabel}`;
    if (s.workoutShown) return 'la séance choisie a démarré avant le départ';
  });
  await shot('4-echauffement');

  // Arrêter puis reprendre l'échauffement avant le départ : on garde son groupe.
  await click('ride-toggle');
  await waitFor(() => document.getElementById('ride-toggle')?.textContent.trim() === 'Démarrer la sortie');
  // Le récapitulatif de l'arrêt, s'il s'est ouvert, propose la reprise ; sinon le bouton de la sortie.
  await page.evaluate(() => (document.querySelector('#recap[open] [data-r="continue"]') ?? document.getElementById('ride-toggle')).click());
  await waitFor(() => document.getElementById('ride-toggle')?.textContent.trim() === 'Arrêter la sortie' && !document.getElementById('recap').open);
  await steps.mark('échauffement arrêté puis repris : toujours dans le groupe', (s) => {
    if (last('groupLeave')) return 'le groupe a été quitté avant le départ';
    if (s.rideLabel !== 'Arrêter la sortie' || s.recapOpen) return `bouton = ${s.rideLabel}, récapitulatif ouvert = ${s.recapOpen}`;
    if (!/· 2 coureurs$/.test(s.departPill ?? '')) return `pastille du départ = ${s.departPill}`;
    if (s.workoutShown) return 'la séance choisie a démarré avant le départ';
  });

  // La pastille ouvre la salle d'attente sans quitter ni arrêter la sortie.
  await page.evaluate(() => window.__diag.push('--- je touche la pastille'));
  await page.click('#group-pill', { timeout: CLICK_MS });
  await page.evaluate(() => window.__diag.push('--- toucher rendu'));
  await waitFor(() => document.getElementById('online-panel').open && document.querySelectorAll('[data-o="lobby-members"] .op-pedals').length === 2 && document.querySelector('[data-o="warmup"]').hidden);
  console.log('DIAG ' + JSON.stringify(await page.evaluate(() => { const p = document.getElementById('online-panel'); const r = p.getBoundingClientRect(); const pill = document.getElementById('group-pill').getBoundingClientRect(); return { open: p.open, display: getComputedStyle(p).display, rect: [r.x, r.y, r.width, r.height], pill: [pill.x, pill.y, pill.width, pill.height], pedals: document.querySelectorAll('[data-o="lobby-members"] .op-pedals').length, warmupHidden: document.querySelector('[data-o="warmup"]').hidden, lobbyHidden: document.querySelector('[data-o="lobby"]').hidden, nowHidden: document.querySelector('[data-o="now"]').hidden, actif: document.activeElement?.id || document.activeElement?.tagName }; })));
  console.log('DIAG journal\n' + (await page.evaluate(() => window.__diag.join('\n'))));
  await steps.mark('pastille touchée : la salle d’attente, sans arrêter la sortie', (s) => {
    if (!s.panelOpen || s.lobbyHidden !== false) return 'la salle d’attente n’est pas ouverte';
    if (s.hash !== '#sortie' || s.rideLabel !== 'Arrêter la sortie') return `écran = ${s.hash}, bouton = ${s.rideLabel}`;
    if (s.pedals !== 2) return `les deux coureurs pédalent : ${s.pedals}`;
    if (s.warmupHidden !== true) return '« S’échauffer » reste proposé alors que je roule';
  });
  await shot('5-attente-en-sortie');

  // « Partir maintenant » : la salle ramène le départ à dix secondes. La page note elle-même les chiffres du grand décompte :
  // elle peut se figer et ne laisser au test que quelques-unes de ces secondes.
  await page.evaluate(() => {
    const seen = (window.__counts = []);
    new MutationObserver(() => {
      const count = document.getElementById('group-countdown');
      const n = count && !count.hidden ? count.querySelector('b').textContent : '';
      if (n && seen.at(-1) !== n) seen.push(n);
    }).observe(document.getElementById('group-departure'), { subtree: true, childList: true, characterData: true, attributes: true });
  });
  await page.click('[data-o="now"]', { timeout: CLICK_MS });
  await waitFor(() => window.__counts.length > 0);
  await steps.mark('« Partir maintenant » : le grand décompte', (s) => {
    const asked = heard.filter((m) => m.type === 'groupStartNow').length;
    if (asked !== 1) return `la salle a reçu ${asked} « groupStartNow »`;
    if (!s.countsSeen.length || s.countsSeen.some((n) => !(Number(n) >= 1 && Number(n) <= 10))) return `grand décompte = ${JSON.stringify(s.countsSeen)}`;
    if (last('groupLeave')) return 'le groupe a été quitté avant le départ';
  });

  // Au départ : la sortie bascule dans le groupe, la séance tourne avec son horloge, sans pause ni palier suivant.
  await waitFor(() => /Séance de groupe · 2 coureurs/.test(document.getElementById('crowd')?.textContent ?? '') && document.getElementById('wo-stop')?.hidden === false, 60_000);
  await steps.mark('départ du groupe : séance verrouillée', (s) => {
    if (s.hash !== '#sortie') return `écran = ${s.hash}`;
    if (!/Séance de groupe · 2 coureurs/.test(s.crowd ?? '')) return `pastille = ${s.crowd}`;
    if (s.pauseHidden !== true || s.skipHidden !== true) return `pause cachée = ${s.pauseHidden}, palier cachée = ${s.skipHidden}`;
    if (!/Quitter/.test(s.stopLabel ?? '')) return `bouton = ${s.stopLabel}`;
    if (s.departPill || s.departCount) return `le décompte reste : ${s.departPill ?? s.departCount}`;
    if (s.panelOpen || s.recapOpen) return `panneau ouvert = ${s.panelOpen}, récapitulatif ouvert = ${s.recapOpen}`;
    if (s.rideLabel !== 'Arrêter la sortie') return `la sortie s’est arrêtée : ${s.rideLabel}`;
    if (s.missed) return 'un message de départ manqué est affiché';
  });
  await shot('6-groupe');

  // Quitter le groupe : la salle le sait, la pastille redevient celle de la salle, la sortie redevient libre.
  await page.evaluate(() => document.getElementById('wo-stop')?.click());
  await sleep(1500); // quelques mesures du trainer : un départ automatique resté armé aurait lancé la séance
  await steps.mark('groupe quitté', (s) => {
    if (s.workoutShown) return 'la séance de l’accueil a démarré toute seule après le groupe';
    if (!last('groupLeave')) return 'la salle n’a pas reçu « groupLeave »';
    if (/Séance de groupe/.test(s.crowd ?? '')) return `pastille = ${s.crowd}`;
    if (/Quitter/.test(s.stopLabel ?? '')) return `bouton = ${s.stopLabel}`;
  });

  await click('ride-toggle');
  await waitFor(() => document.getElementById('recap').open);
  await page.evaluate(() => document.querySelector('#recap [data-r="finish"]')?.click());
  await waitFor(() => location.hash !== '#sortie');

  // Une séance de groupe menée au bout, sans cesser de pédaler : on en sort, la sortie continue en solo et c'est dit.
  await page.evaluate(() => {
    const seen = (window.__carry = { recap: [], road: [] });
    new MutationObserver(() => {
      const carry = document.querySelector('#recap [data-r="carry"]');
      if (carry && !carry.hidden) seen.recap.push(carry.textContent);
      const road = document.querySelector('#follow .rf-notice');
      if (road && !road.hidden) seen.road.push(road.textContent);
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  await click('home-online-chip');
  await waitFor(() => !document.querySelector('[data-o="create"]')?.disabled);
  await page.selectOption('[data-o="workout"]', 'lib:courte');
  await page.evaluate(() => document.querySelector('[data-o="create"]')?.click());
  await waitFor(() => document.querySelector('[data-o="now"]')?.hidden === false);
  await page.click('[data-o="now"]', { timeout: CLICK_MS });
  await waitFor(() => document.getElementById('recap').open, 120_000);
  await waitFor(() => !document.getElementById('recap').open, 60_000);
  await sleep(500);
  const seen = await page.evaluate(() => window.__carry);
  await steps.mark('séance de groupe finie : on continue en solo', (s) => {
    const solo = /séance de groupe est finie\s: tu continues en solo/;
    if (!seen.recap.some((t) => solo.test(t))) return `annonce au récapitulatif : ${seen.recap.at(-1) ?? 'aucune'}`;
    if (!seen.road.some((t) => solo.test(t))) return `annonce sur la route : ${seen.road.at(-1) ?? 'aucune'}`;
    if (s.recapOpen || s.rideLabel !== 'Arrêter la sortie') return `récapitulatif ouvert = ${s.recapOpen}, bouton = ${s.rideLabel}`;
  });
  await shot('7-groupe-fini');
  clearInterval(timer);
  const real = errors.filter((e) => !/Failed to load resource|WebSocket connection/.test(e));
  if (real.length) steps.fail(`erreurs de la page : ${real.slice(0, 3).join(' | ')}`);
  return { trace: { steps: steps.list, heard: heard.map((m) => m.type) }, failures: steps.failures };
};
