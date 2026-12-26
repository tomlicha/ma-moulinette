'use strict';
// Le calendrier des rendez-vous (docs/superpowers/specs/2026-12-23-calendrier-design.md), compte connecté, serveur de comptes
// et salle simulés : au garage, la séance du jour au tableau, l'enseigne « Salle ouverte » pendue à la porte, le panneau
// « Avec les amis » ouvert par la porte, les rendez-vous sur leur écran (sans mes séances), « J'y serai » et son retrait, l'agenda (.ics),
// programmer sur son propre écran (heure refusée, puis acceptée), annuler le sien en deux touches, la salle d'attente (bloquée
// sans trainer, rejointe par l'enseigne), « À venir » par la pastille de l'ancien menu, l'invitation d'un ami en ligne (et celle
// qu'on reçoit, annoncée à la porte), l'enseigne du prochain rendez-vous et le choix de la séance gardés après un
// rechargement, et le visiteur sans compte.
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, sleep, Steps, newContext, watchErrors, screenshot } = require('../lib.cjs');

const USER = { id: 'u1', displayName: 'Tom L.', nameConfirmed: true };
const METHODS = { strava: true, dev: false };
const WORKOUT = { name: 'Sweet spot', steps: [{ kind: 'steady', durationS: 3000, target: { kind: 'ftp', from: 0.9, to: 0.9 } }], messages: [], warnings: [] };

module.exports = async function calendar({ browser, url }) {
  const inDays = (days, h, m) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };
  // Les rendez-vous du faux serveur (src/server/events.ts) : l'un a sa salle ouverte, l'autre attend une inscription.
  const base = { friend: false, mine: false, joined: false, cancelled: false, courseId: 'col', durationS: 3000, visibility: 'all', workout: WORKOUT };
  const events = [
    { ...base, id: 'e-open', name: 'Léa', joined: true, startAt: Date.now() + 5 * 60_000, riders: ['Léa', 'Tom L.'] },
    { ...base, id: 'e-lea', name: 'Léa', friend: true, startAt: inDays(2, 18, 30), riders: ['Léa'] },
  ];
  const posts = [];
  let online = []; // mes amis en ligne : la liste du compte et la réponse de la salle
  const apply = (body) => {
    if (body.create) events.push({ ...base, ...body.create, id: 'e-new', name: USER.displayName, mine: true, joined: true, riders: [USER.displayName] });
    const invited = body.invite && events.find((x) => x.id === body.invite.id);
    if (invited) invited.asked = [...(invited.asked ?? []), body.invite.userId];
    const declined = body.decline && events.find((x) => x.id === body.decline);
    if (declined) {
      declined.declined = true;
      delete declined.invitedBy;
    }
    const e = events.find((x) => x.id === (body.join ?? body.leave ?? body.cancel));
    if (body.join) Object.assign(e, { joined: true, declined: false, riders: [...e.riders, USER.displayName] });
    if (body.leave) Object.assign(e, { joined: false, riders: e.riders.filter((r) => r !== USER.displayName) });
    if (body.cancel) e.cancelled = true;
  };

  const errors = [];
  const heard = [];
  let down = false; // le serveur des rendez-vous ne répond plus
  const fakeServer = (signedIn) => async (r) => {
    const name = new URL(r.request().url()).pathname.split('/').pop();
    const json = (body, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (name === 'me') return json({ user: signedIn ? USER : null, methods: METHODS });
    if (name === 'friends') return json({ friends: online.map((r) => ({ id: r.uid, name: r.name })) });
    if (name !== 'events') return json({}, 404);
    // Sans session, l'adresse refuse : la console du navigateur le note, ce n'est pas une erreur de l'application.
    if (!signedIn) return json({ error: 'unauthorized' }, 401);
    if (down) return json({}, 503);
    if (r.request().method() === 'POST') {
      const body = JSON.parse(r.request().postData() || '{}');
      posts.push(body);
      apply(body);
    }
    return json({ events });
  };

  /** Une page neuve, avec une séance prévue aujourd'hui dans la bibliothèque, une autre dans trois jours. */
  const open = async (signedIn) => {
    const context = await newContext(browser, { viewport: { width: 1280, height: 800 } });
    await context.addInitScript(() => {
      const dayIn = (n) => {
        const d = new Date();
        d.setDate(d.getDate() + n);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      const planned = (id, name, n, power) => ({ id, name, blocks: [{ type: 'steady', durationS: 3600, power }], source: { provider: 'nolio', externalId: id, scheduledAt: dayIn(n) }, updatedAt: Date.now() });
      if (!localStorage.getItem('mamoulinette.workouts')) localStorage.setItem('mamoulinette.workouts', JSON.stringify([planned('w1', 'Endurance 1 h', 0, 0.65), planned('w2', 'Seuil', 3, 0.98)]));
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    watchErrors(page, errors);
    await page.route('**/api/**', fakeServer(signedIn));
    await page.routeWebSocket(/\/api\/world\/ws/, (ws) => {
      const send = (m) => ws.send(JSON.stringify(m));
      send({ type: 'welcome', slot: 1, members: [{ slot: 1, name: USER.displayName }, ...online.map(({ slot, name }) => ({ slot, name }))] });
      ws.onMessage((raw) => {
        if (typeof raw !== 'string' || raw === 'ping') return;
        const msg = JSON.parse(raw);
        heard.push(msg);
        if (msg.type === 'time') send({ type: 'time', c: msg.c, s: Date.now() });
        if (msg.type === 'who') send({ type: 'who', riders: online, groups: [], total: online.length });
        if (msg.type === 'groupOpen') {
          // Comme la salle : elle lit le rendez-vous en base et ouvre son groupe, départ à l'heure dite.
          const e = events.find((x) => x.id === msg.eventId);
          send({ type: 'groupState', group: { id: 'g1', eventId: e.id, name: `Séance de ${e.name}`, workout: e.workout, courseId: e.courseId, t0: e.startAt, members: [{ slot: 1, name: USER.displayName }], ftpW: 250, massKg: 80, leader: 1, routes: [] } });
        }
      });
    });
    await page.goto(url, { waitUntil: 'load' });
    return { context, page };
  };

  // Large : un runner sans GPU se fige plusieurs secondes, et le garage y est long à construire.
  const waitFor = async (page, fn, ms = 30_000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await page.evaluate(fn)) return true;
      await sleep(200);
    }
    return false;
  };
  const shot = (page, name) => {
    const dir = path.join(ROOT, '.e2e');
    fs.mkdirSync(dir, { recursive: true });
    return screenshot(page, path.join(dir, `calendar-${name}.png`));
  };

  let { context, page } = await open(true);
  const snap = (label) =>
    page.evaluate(async (label) => {
      const panel = document.getElementById('calendar-panel');
      // Le panneau glisse depuis la droite : on ne mesure qu'une fois arrivé (sur un runner sans GPU, la page fige et
      // l'animation prend bien plus que ses 220 ms).
      await Promise.all(panel.querySelector('.cal-panel')?.getAnimations().map((a) => a.finished.catch(() => {})) ?? []);
      const text = (n) => n?.textContent.replace(/\s+/g, ' ').trim() ?? null;
      const q = (sel) => panel.querySelector(sel);
      const rect = (n) => n.getBoundingClientRect();
      const shown = (n) => !!n && rect(n).width > 0 && getComputedStyle(n).visibility !== 'hidden';
      const spot = document.querySelector('[data-spot="door"]');
      const pill = document.querySelector('.cal-room');
      const side = q('.cal-panel');
      return {
        label,
        garage: document.querySelector('[data-view="accueil"] .home')?.dataset.garage ?? null,
        dot: spot?.hasAttribute('data-dot') ?? null,
        spotLabel: spot?.getAttribute('aria-label') ?? null,
        wallCalendar: !!document.querySelector('[data-spot="calendar"]'),
        trip: text(document.getElementById('home-trip-workout')),
        board: globalThis.__moulinetteGarage?.frame?.board?.key ?? null,
        pill: shown(pill) ? text(pill) : null,
        sign: shown(document.querySelector('.garage-sign')) ? document.querySelector('.garage-sign').getAttribute('aria-label') : null,
        signFits: (() => {
          const s = document.querySelector('.garage-sign');
          if (!shown(s)) return true;
          const r = rect(s);
          return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
        })(),
        // L'enseigne ne passe pas sous les pastilles de l'en-tête.
        signClear: (() => {
          const s = document.querySelector('.garage-sign');
          if (!shown(s)) return true;
          const a = rect(s);
          return [...document.querySelectorAll('[data-view="accueil"] .home-top > *, [data-view="accueil"] .home-chips > *')].filter(shown).every((n) => {
            const b = rect(n);
            return a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
          });
        })(),
        // « Avec les amis » : une tuile par ami, avec ce qu'elle propose.
        mates: [...panel.querySelectorAll('.cal-friend')].map((t) => `${text(t.querySelector('.cal-friend-name'))}:${text(t.querySelector('button'))}`).join(),
        // « Inviter » : une ligne par rendez-vous, avec ce que dit son bouton.
        invites: [...panel.querySelectorAll('[data-invite]')].map((r) => `${r.dataset.invite}:${text(r.querySelector('button'))}`).join(),
        title: text(q('#cal-title')),
        listShown: !!q('[data-c="days"]') && !q('[data-c="days"]').hidden,
        // Le bouton « Rendez-vous » de l'écran des amis : son texte, ou `null` ailleurs.
        meet: shown(q('[data-c="rendezvous"]')) ? text(q('[data-c="rendezvous"]')) : null,
        open: panel.open,
        days: [...panel.querySelectorAll('.cal-day .cal-kicker')].map(text),
        sessions: [...panel.querySelectorAll('.cal-mine')].map(text),
        events: Object.fromEntries([...panel.querySelectorAll('[data-event]')].map((row) => [row.dataset.event, { text: text(row), actions: [...row.querySelectorAll('[data-action]')].map((b) => b.dataset.action), buttons: [...row.querySelectorAll('button')].map(text) }])),
        note: q('[data-c="note"]:not([hidden])')?.textContent ?? null,
        notice: q('[data-c="notice"]:not([hidden])')?.textContent ?? null,
        canPlan: q('[data-c="plan"]') ? !q('[data-c="plan"]').hidden : null,
        formOpen: q('[data-c="form"]') ? !q('[data-c="form"]').hidden : null,
        formError: q('[data-c="error"]:not([hidden])')?.textContent ?? null,
        // La mise en page : le panneau dans l'écran, rien qui déborde en largeur, des cibles d'au moins 44 px.
        layout:
          panel.open && side
            ? {
                inside: rect(side).left >= -1 && rect(side).right <= innerWidth + 1 && rect(side).bottom <= innerHeight + 1,
                overflow: q('.cal-scroll').scrollWidth - q('.cal-scroll').clientWidth,
                small: [...panel.querySelectorAll('button, input, select')].filter((n) => shown(n) && rect(n).height < 43.5).map((n) => text(n) || n.dataset.c),
              }
            : null,
        lobby: document.querySelector('[data-o="lobby"]')?.hidden === false && !!document.getElementById('online-panel')?.open,
        startNowHidden: document.querySelector('[data-o="now"]')?.hidden ?? null,
      };
    }, label);
  const steps = new Steps(snap);
  const fits = (s) => {
    if (!s.layout) return 'le panneau n’est pas ouvert';
    if (!s.layout.inside || s.layout.overflow > 1 || s.layout.small.length) return `mise en page = ${JSON.stringify(s.layout)}`;
  };
  const tap = (selector) => page.evaluate((s) => document.querySelector(s)?.click(), selector);
  const rowAction = (id, action) => tap(`#calendar-panel [data-event="${id}"] [data-action="${action}"]`);
  const rowText = (id, re) => waitFor(page, `${re}.test(document.querySelector('#calendar-panel [data-event="${id}"]')?.textContent ?? '')`);
  /** « Avec les amis », par la porte du garage. */
  const openDoor = async () => {
    await tap('[data-spot="door"]');
    await waitFor(page, () => !!document.getElementById('calendar-panel').open);
  };

  // --- L'accueil : la séance du jour au tableau, le point sur la porte, la salle ouverte ---
  await waitFor(page, () => !!document.querySelector('[data-view="accueil"] .home')?.dataset.garage, 150_000);
  await waitFor(page, () => !!document.querySelector('.cal-room:not([hidden])') && !!document.querySelector('[data-spot="door"]')?.hasAttribute('data-dot'));
  await waitFor(page, () => /puis/.test(globalThis.__moulinetteGarage?.frame?.board?.key ?? 'puis'));
  const ready = await page.evaluate(() => document.querySelector('.home').dataset.garage === 'ready');
  await steps.mark('garage : la séance du jour prête, la salle ouverte sur l’enseigne', (s) => {
    if (s.wallCalendar) return 'le calendrier est encore au mur';
    if (!/^Prévu aujourd’hui : Endurance 1 h · 60 min en ERG$/.test(s.trip ?? '')) return `ta sortie = ${s.trip}`;
    if (s.garage === 'ready' && !/^lib:w1\|today\|puis \S+ \d+(er)? : Seuil$/.test(s.board ?? '')) return `tableau = ${s.board}`;
    if (!s.dot || !/aujourd’hui/.test(s.spotLabel ?? '')) return `porte = ${s.dot} ${s.spotLabel}`;
    if (ready && (s.sign !== 'Salle ouverte · Rejoindre : Sweet spot' || !s.signFits || s.pill)) return `enseigne = ${s.sign}, dans l’écran : ${s.signFits}, pastille = ${s.pill}`;
    if (!ready && !/^Salle ouverte · \d\d:\d\d$/.test(s.pill ?? '')) return `pastille = ${s.pill}`;
    if (s.open) return 'le panneau est déjà ouvert';
  });
  await shot(page, '0-garage');

  // --- Le panneau ---
  await openDoor();
  await waitFor(page, () => document.querySelectorAll('#calendar-panel [data-event]').length === 2);
  await sleep(400); // le panneau glisse depuis la droite
  await steps.mark('« Avec les amis » : les amis seuls, « Rendez-vous » au pied', (s) => {
    if (s.title !== 'Avec les amis' || s.listShown || s.meet !== 'Rendez-vous · 2') return `titre = ${s.title}, liste = ${s.listShown}, bouton = ${s.meet}`;
    return fits(s);
  });
  await shot(page, '1-amis');
  await tap('#calendar-panel [data-c="rendezvous"]');
  await sleep(400); // le panneau glisse depuis la droite
  await steps.mark('« Rendez-vous » : les deux, sur leur écran, sans mes séances', (s) => {
    if (!s.open) return 'le panneau est fermé';
    if (s.title !== 'Rendez-vous' || !s.listShown || s.meet || s.days[0] !== 'Aujourd’hui' || s.sessions.length) return `titre = ${s.title}, jours = ${s.days}, séances = ${s.sessions}`;
    if (s.events['e-open']?.actions.join() !== 'enter') return `salle ouverte : ${s.events['e-open']?.actions}`;
    if (s.events['e-lea']?.actions.join() !== 'join') return `à venir : ${s.events['e-lea']?.actions}`;
    if (!/18:30.*Sweet spot.*Léa · Col des Érables · 1 inscrit/.test(s.events['e-lea'].text)) return `ligne = ${s.events['e-lea'].text}`;
    return fits(s);
  });
  await shot(page, '1-panneau');

  await rowAction('e-lea', 'join');
  await rowText('e-lea', /Tu y es/);
  await steps.mark('« J’y serai » : inscrit', (s) => {
    if (JSON.stringify(posts.at(-1)) !== JSON.stringify({ join: 'e-lea' })) return `envoi = ${JSON.stringify(posts.at(-1))}`;
    const e = s.events['e-lea'];
    if (e.actions.join() !== 'leave' || !/2 inscrits/.test(e.text)) return `ligne = ${e.text}`;
  });
  await rowAction('e-lea', 'leave');
  await waitFor(page, () => !!document.querySelector('#calendar-panel [data-event="e-lea"] [data-action="join"]'));
  await steps.mark('« Je n’y serai plus » : désinscrit', (s) => {
    if (JSON.stringify(posts.at(-1)) !== JSON.stringify({ leave: 'e-lea' })) return `envoi = ${JSON.stringify(posts.at(-1))}`;
    if (/Tu y es/.test(s.events['e-lea'].text)) return `ligne = ${s.events['e-lea'].text}`;
  });

  // « Ajouter à mon agenda » : un fichier .ics, avec le rappel.
  try {
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), tap('#calendar-panel [data-event="e-lea"] .cal-link')]);
    const ics = fs.readFileSync(await download.path(), 'utf8');
    if (!/BEGIN:VCALENDAR[\s\S]*SUMMARY:Séance de groupe : Sweet spot[\s\S]*BEGIN:VALARM/.test(ics)) steps.fail(`agenda = ${ics.slice(0, 200)}`);
  } catch (e) {
    steps.fail(`agenda : aucun fichier (${String(e.message).split('\n')[0]})`);
  }

  // --- Programmer ---
  await tap('#calendar-panel [data-c="plan"]');
  await waitFor(page, () => !document.querySelector('#calendar-panel [data-c="form"]').hidden);
  await steps.mark('programmer : son propre écran', (s) => (s.title === 'Programmer une séance' && s.formOpen && !s.listShown ? fits(s) : `titre = ${s.title}, liste = ${s.listShown}`));
  await shot(page, '2-programmer');
  await tap('#calendar-panel [data-c="back"]');
  await steps.mark('retour : les rendez-vous reviennent', { title: 'Rendez-vous', formOpen: false, listShown: true, open: true });
  await tap('#calendar-panel [data-c="back"]');
  await steps.mark('retour : les amis reviennent', { title: 'Avec les amis', listShown: false, open: true });
  await tap('#calendar-panel [data-c="rendezvous"]');
  // Échap remonte d'un écran sans fermer le panneau.
  await page.keyboard.press('Escape');
  await steps.mark('Échap : les amis, le panneau reste ouvert', { title: 'Avec les amis', open: true });
  await tap('#calendar-panel [data-c="rendezvous"]');
  await tap('#calendar-panel [data-c="plan"]');
  /** Dans trois jours à 19 h, à l'heure du navigateur. */
  const { day, at } = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    d.setHours(19, 0, 0, 0);
    return { day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, at: d.getTime() };
  });
  const sent = posts.length;
  // Il y a une minute : trop tard pour être programmé.
  const past = await page.evaluate(() => {
    const d = new Date(Date.now() - 60_000);
    const two = (n) => String(n).padStart(2, '0');
    return { date: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time: `${two(d.getHours())}:${two(d.getMinutes())}` };
  });
  await page.fill('#calendar-panel [data-c="date"]', past.date);
  await page.fill('#calendar-panel [data-c="time"]', past.time);
  await tap('#calendar-panel [data-c="submit"]');
  await steps.mark('programmer : une heure passée est refusée, rien n’est envoyé', (s) => {
    if (!/30 minutes/.test(s.formError ?? '')) return `erreur = ${s.formError}`;
    if (posts.length !== sent) return `envoi = ${JSON.stringify(posts.at(-1))}`;
    return fits(s);
  });
  await shot(page, '2-formulaire');
  // Un autre onglet, puis le retour : le formulaire et ce qu'on y a mis sont toujours là.
  await page.fill('#calendar-panel [data-c="time"]', '07:07');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.visibilityState;
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await sleep(500);
  const kept = await page.inputValue('#calendar-panel [data-c="time"]');
  if (kept !== '07:07') steps.fail(`onglet caché : heure saisie = ${kept}`);
  await steps.mark('onglet caché puis revenu : le formulaire est toujours là', { open: true, formOpen: true, title: 'Programmer une séance' });
  // Le serveur ne répond plus : le formulaire reste, et dit pourquoi rien n'est parti.
  await page.fill('#calendar-panel [data-c="date"]', day);
  await page.fill('#calendar-panel [data-c="time"]', '19:00');
  down = true;
  await tap('#calendar-panel [data-c="submit"]');
  await waitFor(page, () => /joindre le serveur/.test(document.querySelector('#calendar-panel [data-c="error"]').textContent));
  await steps.mark('réseau coupé : le formulaire reste, avec l’échec', (s) => (s.formOpen && /joindre le serveur/.test(s.formError ?? '') ? undefined : `formulaire = ${s.formOpen}, erreur = ${s.formError}`));
  down = false;
  await page.fill('#calendar-panel [data-c="date"]', day);
  await page.fill('#calendar-panel [data-c="time"]', '19:00');
  await page.selectOption('#calendar-panel [data-c="course"]', 'col');
  await page.selectOption('#calendar-panel [data-c="visibility"]', 'friends');
  await tap('#calendar-panel [data-c="submit"]');
  await waitFor(page, () => !!document.querySelector('#calendar-panel [data-event="e-new"]'));
  await steps.mark('programmé : mon rendez-vous entre amis, le formulaire refermé', (s) => {
    const create = posts.at(-1)?.create;
    if (!create || create.courseId !== 'col' || create.visibility !== 'friends' || create.startAt !== at || !create.workout?.name || !(create.ftpW > 0) || !(create.massKg > 0)) return `envoi = ${JSON.stringify(create)}, attendu à ${at}`;
    if (s.formOpen) return 'le formulaire est resté ouvert';
    const e = s.events['e-new'];
    if (!/19:00.*Ta séance de groupe.*entre amis.*Tu y es/.test(e.text) || e.actions.join() !== 'cancel') return `ligne = ${e.text} ${e.actions}`;
  });

  // Annuler le sien prévient les inscrits : deux touches.
  const before = posts.length;
  await rowAction('e-new', 'cancel');
  await steps.mark('annuler : une confirmation est demandée', (s) => {
    if (!s.events['e-new'].buttons.includes('Confirmer l’annulation')) return `boutons = ${s.events['e-new'].buttons}`;
    if (posts.length !== before) return 'annulé sans confirmation';
  });
  await rowAction('e-new', 'cancel');
  await rowText('e-new', /Annulé/);
  await sleep(300);
  await steps.mark('annulé : la ligne le dit, la salle est prévenue', (s) => {
    if (JSON.stringify(posts.at(-1)) !== JSON.stringify({ cancel: 'e-new' })) return `envoi = ${JSON.stringify(posts.at(-1))}`;
    if (s.events['e-new'].actions.length) return `gestes restants = ${s.events['e-new'].actions}`;
    if (!heard.some((m) => m.type === 'eventCancelled' && m.eventId === 'e-new')) return 'la salle n’a pas reçu « eventCancelled »';
  });

  // --- La salle d'attente ---
  await rowAction('e-open', 'enter');
  await steps.mark('salle d’attente sans trainer : la raison est dite', (s) => {
    if (!/Connecte ton home trainer/.test(s.notice ?? '')) return `raison = ${s.notice}`;
    if (heard.some((m) => m.type === 'groupOpen')) return 'la salle a été demandée';
  });
  await tap('#calendar-panel [data-c="close"]');
  await tap('#connect-sim');
  await waitFor(page, () => document.getElementById('state')?.textContent === 'Connecté');
  await tap(ready ? '.garage-sign' : '.cal-room');
  await waitFor(page, () => document.querySelector('[data-o="lobby"]')?.hidden === false && document.getElementById('online-panel')?.open);
  await steps.mark('l’enseigne « Salle ouverte » : la salle d’attente du rendez-vous', (s) => {
    if (!s.lobby) return 'la salle d’attente n’est pas ouverte';
    if (s.startNowHidden !== true) return '« Partir maintenant » est proposé pour un rendez-vous';
    if (s.open) return 'le calendrier est resté ouvert';
    if (s.pill) return `pastille encore là : ${s.pill}`;
    if (heard.find((m) => m.type === 'groupOpen')?.eventId !== 'e-open') return 'la salle n’a pas reçu « groupOpen »';
  });
  await shot(page, '3-salle');

  // --- L'ancien menu : la pastille « Calendrier » ---
  await page.evaluate(() => localStorage.setItem('mamoulinette.accueil', 'classique'));
  await page.reload({ waitUntil: 'load' });
  await waitFor(page, () => !!document.getElementById('home-calendar-chip')?.getBoundingClientRect().width);
  await sleep(500);
  const header = await page.evaluate(() => {
    const rect = (n) => n.getBoundingClientRect();
    const chip = document.getElementById('home-calendar-chip');
    const kicker = document.getElementById('home-world-kicker');
    const covered = [...document.querySelectorAll('.home-chips .home-chip')].some((c) => {
      const [a, b] = [rect(c), rect(kicker)];
      return a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    });
    return { width: rect(chip).width, height: rect(chip).height, right: rect(chip).right, screen: innerWidth, covered };
  });
  if (header.width < 43.5 || header.height < 43.5 || header.right > header.screen) steps.fail(`pastille de l’ancien menu = ${JSON.stringify(header)}`);
  if (header.covered) steps.fail('une pastille de l’en-tête couvre le titre du monde');
  await shot(page, '4-ancien-menu');
  await tap('#home-calendar-chip');
  await waitFor(page, () => document.querySelectorAll('#calendar-panel [data-event]').length === 3);
  await sleep(400);
  await steps.mark('ancien menu : la pastille ouvre « À venir », mes séances comprises', (s) => {
    if (!s.open) return 'le panneau est fermé';
    if (s.title !== 'À venir' || !/Endurance 1 h.*Rouler/.test(s.sessions[0] ?? '')) return `titre = ${s.title}, séances = ${s.sessions}`;
    return fits(s);
  });
  await context.close();

  // --- Inviter un ami en ligne : à un rendez-vous pris, puis en en programmant un ---
  events.splice(0, events.length, { ...base, id: 'e-open', name: 'Léa', joined: true, startAt: Date.now() + 5 * 60_000, riders: ['Léa', USER.displayName] });
  online = [{ slot: 2, name: 'Zoé', uid: 'u-zoe', friend: true, riding: false, open: true }];
  ({ context, page } = await open(true));
  await waitFor(page, () => !!document.querySelector('[data-view="accueil"] .home')?.dataset.garage, 150_000);
  await openDoor();
  // La tuile de la salle (place 2) : en dev, des amis factices tiennent la porte le temps de s'y relier.
  await waitFor(page, () => !!document.querySelector('#calendar-panel .cal-friend[data-slot="2"] button'));
  await sleep(400); // le panneau glisse depuis la droite
  await steps.mark('ami en ligne : « Inviter » sur sa tuile', (s) => (s.mates === 'Zoé:Inviter' ? fits(s) : `tuiles = ${s.mates}`));
  await tap('#calendar-panel .cal-friend button');
  await sleep(300);
  await steps.mark('« Inviter Zoé » : le rendez-vous pris est proposé', (s) => {
    if (s.title !== 'Inviter Zoé' || s.invites !== 'e-open:Inviter' || !s.canPlan) return `titre = ${s.title}, lignes = ${s.invites}, programmer = ${s.canPlan}`;
    return fits(s);
  });
  await tap('#calendar-panel [data-invite="e-open"] button');
  await waitFor(page, () => !!document.querySelector('#calendar-panel [data-invite="e-open"] button:disabled'));
  await steps.mark('invitation envoyée', (s) => {
    if (JSON.stringify(posts.at(-1)) !== JSON.stringify({ invite: { id: 'e-open', userId: 'u-zoe' } })) return `envoi = ${JSON.stringify(posts.at(-1))}`;
    if (s.invites !== 'e-open:✓ Invitation envoyée') return `lignes = ${s.invites}`;
  });

  // « Programmer » depuis cet écran : le rendez-vous, puis l'invitation.
  const planned = posts.length;
  await tap('#calendar-panel [data-c="plan"]');
  await page.fill('#calendar-panel [data-c="date"]', day);
  await page.fill('#calendar-panel [data-c="time"]', '19:00');
  await page.selectOption('#calendar-panel [data-c="course"]', 'col');
  // Une balade : en tête de la liste, et l'aide du formulaire dit comment on roulera.
  await page.selectOption('#calendar-panel [data-c="workout"]', 'balade:3600');
  const hint = await page.textContent('#calendar-panel [data-c="hint"]');
  if (!/ceux de derrière sont aidés/.test(hint ?? '')) steps.fail(`aide du formulaire = ${hint}`);
  await tap('#calendar-panel [data-c="submit"]');
  await waitFor(page, () => !!document.querySelector('#calendar-panel [data-invite="e-new"] button:disabled'));
  await sleep(300);
  await steps.mark('balade programmée depuis « Inviter » : invité dans la foulée', (s) => {
    const [create, invite] = posts.slice(planned);
    if (create?.create?.workout?.freeRide !== true) return `envoi = ${JSON.stringify(create)}`;
    if (!create?.create || JSON.stringify(invite) !== JSON.stringify({ invite: { id: 'e-new', userId: 'u-zoe' } })) return `envois = ${JSON.stringify(posts.slice(planned))}`;
    if (s.title !== 'Inviter Zoé' || !s.invites.includes('e-new:✓ Invitation envoyée')) return `titre = ${s.title}, lignes = ${s.invites}`;
    return fits(s);
  });
  await shot(page, '7-inviter');
  await tap('#calendar-panel [data-c="close"]');
  await waitFor(page, () => !document.getElementById('calendar-panel').open);
  await openDoor();
  await sleep(400);
  await steps.mark('refermé puis rouvert : les amis, pas l’invitation en cours', { title: 'Avec les amis', open: true });
  await context.close();

  // --- Invité : la porte dit par qui, un toucher mène à la réponse ---
  const INVITER = 'Maximilienne de Beauregard-Lapointe'; // un nom long : l'enseigne le coupe
  online = [];
  const invitation = { ...base, id: 'e-marc', name: INVITER, friend: true, invitedBy: INVITER, startAt: inDays(1, 18, 30), riders: [INVITER] };
  events.splice(0, events.length); // l'invitation n'est pas encore partie
  ({ context, page } = await open(true));
  await waitFor(page, () => !!document.querySelector('[data-view="accueil"] .home')?.dataset.garage, 150_000);
  await sleep(1000); // la première lecture : sans invitation
  events.push(invitation);
  if (ready) {
    // Sans rien toucher : la liste se relit d'elle-même chaque minute.
    await waitFor(page, () => !!document.querySelector('.garage-sign:not([hidden])'), 120_000);
    await sleep(800);
    await steps.mark('enseigne : qui invite, dans l’écran, hors de l’en-tête', (s) =>
      s.sign === `${INVITER} t’invite · Demain · 18:30 Sweet spot` && s.signFits && s.signClear ? undefined : `enseigne = ${s.sign}, dans l’écran : ${s.signFits}, dégagée : ${s.signClear}`,
    );
    await shot(page, '8-invitation');
    await tap('.garage-sign');
    await waitFor(page, () => !!document.getElementById('calendar-panel').open);
  } else {
    await openDoor();
    await tap('#calendar-panel [data-c="rendezvous"]');
  }
  await waitFor(page, () => !!document.querySelector('#calendar-panel [data-event="e-marc"]'));
  await sleep(400);
  await steps.mark('invité : la ligne le dit', (s) => {
    const e = s.events['e-marc'];
    if (s.title !== 'Rendez-vous' || !e?.text.includes(`${INVITER} t’invite`) || e.actions.join() !== 'join,decline') return `titre = ${s.title}, ligne = ${e?.text} ${e?.actions}`;
    return fits(s);
  });
  await shot(page, '8-invite');
  await rowAction('e-marc', 'decline');
  await waitFor(page, () => !document.querySelector('#calendar-panel [data-event="e-marc"] [data-action="decline"]'));
  await steps.mark('« Non merci » : plus d’invitation, « J’y serai » reste', (s) => {
    if (JSON.stringify(posts.at(-1)) !== JSON.stringify({ decline: 'e-marc' })) return `envoi = ${JSON.stringify(posts.at(-1))}`;
    const e = s.events['e-marc'];
    if (/t’invite/.test(e.text) || e.actions.join() !== 'join') return `ligne = ${e.text} ${e.actions}`;
  });
  if (ready) {
    await tap('#calendar-panel [data-c="close"]');
    await sleep(800);
    await steps.mark('refusé : plus d’enseigne', (s) => (s.sign === null ? undefined : `enseigne = ${s.sign}`));
    await openDoor();
    await tap('#calendar-panel [data-c="rendezvous"]');
    await waitFor(page, () => !!document.querySelector('#calendar-panel [data-event="e-marc"]'));
  }
  await rowAction('e-marc', 'join');
  await rowText('e-marc', /Tu y es/);
  await steps.mark('« J’y serai » : l’invitation est répondue', (s) => {
    if (JSON.stringify(posts.at(-1)) !== JSON.stringify({ join: 'e-marc' })) return `envoi = ${JSON.stringify(posts.at(-1))}`;
    if (/t’invite/.test(s.events['e-marc'].text)) return `ligne = ${s.events['e-marc'].text}`;
  });
  if (ready) {
    await tap('#calendar-panel [data-c="close"]');
    await waitFor(page, () => !!document.querySelector('.garage-sign:not([hidden])'));
    await sleep(800);
    await steps.mark('l’enseigne ne dit plus « t’invite »', (s) => (s.sign === 'Demain · 18:30 Sweet spot' && s.signClear ? undefined : `enseigne = ${s.sign}, dégagée : ${s.signClear}`));
  }
  await context.close();

  // --- Le choix fait à la main tient après un rechargement ---
  // Plus de salle ouverte : l'enseigne annonce le rendez-vous de demain.
  events.splice(0, events.length, { ...base, id: 'e-lea', name: 'Léa', friend: true, startAt: inDays(1, 18, 30), riders: ['Léa'] });
  ({ context, page } = await open(true));
  await waitFor(page, () => !!document.querySelector('[data-view="accueil"] .home')?.dataset.garage, 150_000);
  await waitFor(page, () => /^Prévu/.test(document.getElementById('home-trip-workout').textContent));
  await tap('[data-wo=""]');
  await page.reload({ waitUntil: 'load' });
  await waitFor(page, () => !!document.querySelector('[data-view="accueil"] .home')?.dataset.garage, 150_000);
  await sleep(800);
  await steps.mark('sortie libre choisie : elle tient après un rechargement', (s) => (/^sortie libre/.test(s.trip ?? '') ? undefined : `ta sortie = ${s.trip}`));
  if (ready) {
    await waitFor(page, () => !!document.querySelector('.garage-sign:not([hidden])'));
    await steps.mark('l’enseigne du prochain rendez-vous', (s) => (s.sign === 'Demain · 18:30 Sweet spot' && s.signFits ? undefined : `enseigne = ${s.sign}, dans l’écran : ${s.signFits}`));
    await shot(page, '6-enseigne');
    await tap('.garage-sign');
    await waitFor(page, () => !!document.getElementById('calendar-panel').open);
    await steps.mark('l’enseigne touchée : droit aux rendez-vous', { open: true, title: 'Rendez-vous', listShown: true });
  }
  await context.close();

  // --- Sans compte : mes séances seules, et comment voir le reste ---
  ({ context, page } = await open(false));
  await waitFor(page, () => !!document.querySelector('[data-view="accueil"] .home')?.dataset.garage, 150_000);
  await waitFor(page, () => !!document.getElementById('home-calendar-chip'));
  await openDoor();
  await tap('#calendar-panel [data-c="rendezvous"]');
  await waitFor(page, () => !!document.querySelector('#calendar-panel[open] [data-c="note"]:not([hidden])'));
  await sleep(400);
  await steps.mark('visiteur : l’invitation à se connecter, rien à programmer, pas d’enseigne', (s) => {
    if (!/Connecte-toi avec Strava/.test(s.note ?? '')) return `note = ${s.note}`;
    if (s.canPlan !== false) return '« Programmer » est proposé';
    if (Object.keys(s.events).length || s.sessions.length || s.sign) return `rendez-vous = ${Object.keys(s.events)}, séances = ${s.sessions}, enseigne = ${s.sign}`;
    if (s.pill) return `pastille = ${s.pill}`;
    return fits(s);
  });
  await shot(page, '5-visiteur');
  await context.close();
  // Ce que le navigateur écrit seul en console : le 401 du visiteur, les adresses non simulées.
  const real = errors.filter((e) => !/Failed to load resource|WebSocket connection/.test(e));
  if (real.length) steps.fail(`erreurs de la page : ${real.slice(0, 3).join(' | ')}`);
  return { trace: { steps: steps.list, heard: heard.map((m) => m.type) }, failures: steps.failures };
};
