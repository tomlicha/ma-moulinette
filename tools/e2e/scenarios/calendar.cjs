'use strict';
// Le calendrier des rendez-vous (docs/superpowers/specs/2026-12-23-calendrier-design.md), compte connecté, serveur de comptes
// et salle simulés. Le panneau, sans la scène 3D (la porte l'ouvre alors) : la séance du jour, « Avec les amis », les
// rendez-vous sur leur écran (sans mes séances), « J'y serai » et son retrait, l'agenda (.ics), programmer sur son propre écran
// (heure refusée, puis acceptée), annuler le sien en deux touches, la salle d'attente (bloquée sans trainer), « À venir » par
// la pastille de l'ancien menu, l'invitation d'un ami en ligne et celle qu'on reçoit, le choix de la séance gardé après un
// rechargement, le visiteur sans compte. Puis le mur des sorties du garage
// (docs/superpowers/specs/2026-12-30-sorties-au-mur-design.md) : les affiches, la barre et ses gestes, « Inviter » et
// « Proposer » sans quitter le mur, l'enseigne (qui annonce l'invitation), les noms à la porte, les pages, la salle
// d'attente, le visiteur.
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
  let away = []; // mes amis hors ligne : dans la liste du compte seulement
  /** L'identifiant de la prochaine sortie prise : un autre pour une seconde, la page garde la première jusqu'à sa relecture. */
  let newId = 'e-new';
  const apply = (body) => {
    if (body.create) events.push({ ...base, ...body.create, id: newId, name: USER.displayName, mine: true, joined: true, riders: [USER.displayName] });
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
    if (name === 'friends') return json({ friends: [...online.map((r) => ({ id: r.uid, name: r.name })), ...away] });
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

  /**
   * Une page neuve, avec une séance prévue aujourd'hui dans la bibliothèque, une autre dans trois jours. `flat` : la scène 3D
   * ne se charge pas, la porte ouvre le panneau.
   */
  const open = async (signedIn, { flat = true } = {}) => {
    const context = await newContext(browser, { viewport: { width: 1280, height: 800 } });
    await context.addInitScript(() => {
      const dayIn = (n) => {
        const d = new Date();
        d.setDate(d.getDate() + n);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      // La carte des nouveautés, fenêtre par-dessus l'accueil, prendrait le focus et le premier Échap.
      for (const mark of ['announced', 'read']) localStorage.setItem(`mamoulinette.whatsnew.${mark}`, '9999-12-31');
      // La feuille de partage du téléphone, qu'aucun navigateur de test n'ouvre : elle garde les fichiers qu'on lui tend.
      window.__shared = [];
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: (data) => !!data.files?.length });
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => void window.__shared.push(data.files[0]) });
      const planned = (id, name, n, power) => ({ id, name, blocks: [{ type: 'steady', durationS: 3600, power }], source: { provider: 'nolio', externalId: id, scheduledAt: dayIn(n) }, updatedAt: Date.now() });
      if (!localStorage.getItem('mamoulinette.workouts')) localStorage.setItem('mamoulinette.workouts', JSON.stringify([planned('w1', 'Endurance 1 h', 0, 0.65), planned('w2', 'Seuil', 3, 0.98)]));
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    watchErrors(page, errors);
    if (flat) await page.route('**/render/garage/garage-view*', (r) => r.abort());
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
    if (!/5 minutes/.test(s.formError ?? '')) return `erreur = ${s.formError}`;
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

  await wall();

  // --- Le mur des sorties, au garage ---
  async function wall() {
    const INVITEE = { ...base, id: 'e-marc', name: INVITER, friend: true, invitedBy: INVITER, startAt: inDays(1, 18, 30), riders: [INVITER] };
    const session = (name) => ({ ...WORKOUT, name });
    events.splice(0, events.length); // l'invitation n'est pas encore partie
    // Zoé est là dès l'accueil de la salle : un ami qu'elle n'a pas annoncé ne paraîtrait pas à la porte.
    online = [{ slot: 2, name: 'Zoé', uid: 'u-zoe', friend: true, riding: false, open: true }];
    away = [{ id: 'u-marc', name: 'Marc' }];
    // Ce que le panneau a déjà dit à la salle ne compte pas pour le mur.
    const past = heard.length;
    const said = () => heard.slice(past);
    ({ context, page } = await open(true, { flat: false })); // les mêmes `page` que `tap`
    await waitFor(page, () => !!document.querySelector('[data-view="accueil"] .home')?.dataset.garage, 150_000);
    if (!(await page.evaluate(() => document.querySelector('.home').dataset.garage === 'ready'))) {
      console.log('  mur des sorties : pas de scène 3D, non joué');
      return context.close();
    }

    const wallSnap = (label) =>
      page.evaluate((label) => {
        const home = document.querySelector('[data-view="accueil"] .home');
        const root = document.getElementById('garage-wall');
        const box = (n) => n.getBoundingClientRect();
        const shown = (n) => !!n && box(n).width > 0 && getComputedStyle(n).visibility !== 'hidden';
        const text = (n) => n?.textContent.replace(/\s+/g, ' ').trim() ?? null;
        const q = (sel) => root.querySelector(sel);
        const posters = [...root.querySelectorAll('.wall-poster')].filter(shown);
        const bar = [...root.querySelectorAll('.wall-bar')].find(shown) ?? null;
        const hint = [...root.querySelectorAll('.wall-hint')].find(shown) ?? null;
        const on = home.dataset.wall !== undefined;
        // Face au mur : le titre, la croix, les affiches et la barre tiennent dans l'écran sans se chevaucher, et tout ce
        // qui se touche fait 44 px (les flèches se posent exprès sur le bord des affiches).
        const problems = [];
        if (on) {
          const blocks = [['titre', q('.wall-title')], ['croix', q('.wall-close')], ['aide', hint], ['barre', bar], ...posters.map((p, i) => [`affiche ${i + 1}`, p])].filter(([, n]) => shown(n));
          const controls = [...root.querySelectorAll('button, select, input')].filter(shown);
          for (const [name, n] of [...blocks, ...controls.map((c) => [c.className, c])]) {
            const r = box(n);
            if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) problems.push(`${name} sort de l’écran`);
          }
          blocks.forEach(([name, n], i) =>
            blocks.slice(i + 1).forEach(([other, m]) => {
              const [a, b] = [box(n), box(m)];
              if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) problems.push(`${name} chevauche ${other}`);
            }),
          );
          for (const c of controls) if (box(c).width < 43.5 || box(c).height < 43.5) problems.push(`cible trop petite : ${c.className} ${text(c)}`);
          // Sous 16 px, iPhone zoome sur la case touchée.
          for (const c of controls) if (c.matches('select, input') && parseFloat(getComputedStyle(c).fontSize) < 16) problems.push(`case sous 16 px : ${c.getAttribute('aria-label') ?? c.className}`);
        }
        const sign = document.querySelector('.garage-sign');
        const chosen = posters.find((p) => p.getAttribute('aria-pressed') === 'true');
        return {
          label,
          wall: on,
          posters: posters.map((p) => p.getAttribute('aria-label')),
          chosen: chosen?.getAttribute('aria-label') ?? null,
          title: text(bar?.querySelector('.wall-bar-title')),
          sub: text(bar?.querySelector('.wall-bar-sub:not([hidden])')),
          note: text(bar?.querySelector('.wall-bar-note:not([hidden])')),
          acts: bar ? [...bar.querySelectorAll('.wall-btn')].filter(shown).map((b) => b.dataset.act).join() : '',
          main: text(bar?.querySelector('.wall-btn-main')),
          hint: text(hint),
          mates: bar ? [...bar.querySelectorAll('.wall-mate')].filter(shown).map((m) => `${text(m.querySelector('.wall-mate-name'))}:${text(m.querySelector('.wall-mate-state'))}`).join() : '',
          cancel: text(bar?.querySelector('.wall-btn[data-act="cancel"]')),
          arrows: [...root.querySelectorAll('.wall-arrow')].filter(shown).map((a) => a.dataset.dir).join(),
          rides: shown(document.querySelector('[data-spot="rides"]')),
          // Au repos, le bouton des affiches ne passe ni sur l'ordinateur ni sur l'enveloppe.
          ridesClear: ['computer', 'envelope'].every((id) => {
            const [a, b] = ['rides', id].map((s) => document.querySelector(`[data-spot="${s}"]`));
            if (!shown(a) || !shown(b)) return true;
            const [r, o] = [box(a), box(b)];
            return r.right <= o.left + 0.5 || o.right <= r.left + 0.5 || r.bottom <= o.top + 0.5 || o.bottom <= r.top + 0.5;
          }),
          focus: document.activeElement?.dataset?.spot ?? document.activeElement?.className ?? null,
          panel: document.getElementById('calendar-panel').open ? text(document.querySelector('#cal-title')) : null,
          lobby: document.querySelector('[data-o="lobby"]')?.hidden === false && !!document.getElementById('online-panel')?.open,
          online: !!document.getElementById('online-panel')?.open,
          sign: shown(sign) ? sign.getAttribute('aria-label') : null,
          signFits: !shown(sign) || (box(sign).left >= -1 && box(sign).top >= -1 && box(sign).right <= innerWidth + 1 && box(sign).bottom <= innerHeight + 1),
          signClear:
            !shown(sign) ||
            [...document.querySelectorAll('[data-view="accueil"] .home-top > *, [data-view="accueil"] .home-chips > *')].filter(shown).every((n) => {
              const [a, b] = [box(sign), box(n)];
              return a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
            }),
          problems,
        };
      }, label);
    const mark = async (label, check) => {
      steps.snapshot = wallSnap;
      await steps.mark(label, (s) => (s.problems.length ? `mise en page : ${s.problems.slice(0, 3).join(', ')}` : check(s)));
    };
    /** Le mur ouvert, ses affiches posées : la caméra ne bouge plus. */
    const settled = async () => {
      let last = '';
      for (let i = 0; i < 60; i++) {
        const now = await page.evaluate(() => JSON.stringify([...document.querySelectorAll('#garage-wall .wall-poster')].filter((b) => b.getBoundingClientRect().width && getComputedStyle(b).visibility !== 'hidden').map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width)]; })));
        if (now !== '[]' && now === last) return true;
        last = now;
        await sleep(500);
      }
      return false;
    };
    const openWall = async (selector) => {
      await tap(selector);
      await waitFor(page, () => document.querySelector('.home').dataset.wall !== undefined);
      await settled();
    };
    const poster = (i) => page.evaluate((n) => document.querySelectorAll('#garage-wall .wall-poster')[n].click(), i);
    const act = (name) => tap(`#garage-wall .wall-btn[data-act="${name}"]`);
    /**
     * L'image de ma sortie, telle qu'on la reçoit : partagée sur un écran tactile, téléchargée à la souris. Le bouton est
     * touché deux fois de suite : une seule image doit partir (`count`).
     */
    const takePoster = async () => {
      const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
      const downloads = [];
      const keep = (download) => downloads.push(download);
      page.on('download', keep);
      const first = touch ? undefined : page.waitForEvent('download', { timeout: 15_000 });
      await page.evaluate(() => {
        const button = document.querySelector('#garage-wall .wall-btn[data-act="poster"]');
        button.click();
        button.click();
      });
      if (touch) await waitFor(page, () => window.__shared.length > 0);
      else await first;
      await sleep(1500);
      page.off('download', keep);
      if (touch) {
        return page.evaluate(async () => {
          const files = window.__shared.splice(0);
          const image = await createImageBitmap(files[0]);
          return { name: files[0].name, type: files[0].type, w: image.width, h: image.height, shared: true, count: files.length };
        });
      }
      const png = fs.readFileSync(await downloads[0].path());
      return { name: downloads[0].suggestedFilename(), type: 'image/png', w: png.readUInt32BE(16), h: png.readUInt32BE(20), shared: false, count: downloads.length };
    };
    /** L'affiche d'une sortie, par son nom : leur ordre suit l'heure de départ. */
    const posterNamed = (name) => page.evaluate((n) => [...document.querySelectorAll('#garage-wall .wall-poster')].find((p) => p.getAttribute('aria-label')?.startsWith(n))?.click(), name);
    const sent = () => JSON.stringify(posts.at(-1));
    /** Une case de « Proposer », par son nom : une valeur, ou le rang d'une option. */
    const pick = (name, value) =>
      page.evaluate(
        ([label, wanted]) => {
          const control = document.querySelector(`#garage-wall .wall-plan [aria-label="${label}"]`);
          control.value = typeof wanted === 'number' ? control.options[wanted].value : wanted;
          control.dispatchEvent(new Event('change', { bubbles: true }));
        },
        [name, value],
      );
    const hasActs = (acts) => waitFor(page, `[...document.querySelectorAll('#garage-wall .wall-btn')].filter((b) => b.getBoundingClientRect().width).map((b) => b.dataset.act).join() === '${acts}'`);
    /** Le mur quitté, la caméra revenue (1 s de glissé) : le bouton de la porte ne bouge plus. */
    const atRest = async () => {
      let last = '';
      for (let i = 0; i < 60; i++) {
        await sleep(500);
        const now = await page.evaluate(() => { const r = document.querySelector('[data-spot="door"]')?.getBoundingClientRect(); return r?.width ? `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}` : ''; });
        if (now && now === last) return true;
        last = now;
      }
      return false;
    };
    const closeWall = async () => {
      await tap('#garage-wall .wall-close');
      await atRest();
    };

    // L'enseigne dit qui invite, sans rien toucher : la liste se relit d'elle-même chaque minute.
    await sleep(1000); // la première lecture : sans invitation
    // Aucune sortie : l'affiche « + » est au mur dès le repos, avec son bouton.
    await waitFor(page, () => { const b = document.querySelector('[data-spot="rides"]'); return !!b?.getBoundingClientRect().width; });
    await mark('aucune sortie : l’affiche « + » au repos, à toucher', (s) => (!s.wall && s.rides && s.ridesClear ? undefined : `mur = ${s.wall}, affiches : ${s.rides}, dégagées : ${s.ridesClear}`));
    await shot(page, '8-aucune-sortie');
    await openWall('[data-spot="rides"]');
    await mark('aucune sortie, au mur : « Proposer » à la première place', (s) => (s.wall && s.posters.join() === 'Proposer une sortie' && s.title === 'Aucune sortie prévue' ? undefined : `affiches = ${s.posters}, barre = ${s.title}`));
    await closeWall();
    events.push(INVITEE);
    await waitFor(page, () => !!document.querySelector('.garage-sign:not([hidden])'), 120_000);
    await sleep(800);
    await mark('enseigne : qui invite, dans l’écran, hors de l’en-tête', (s) =>
      s.sign === `${INVITER} t’invite · Demain · 18:30 Sweet spot` && s.signFits && s.signClear && s.rides && s.ridesClear
        ? undefined
        : `enseigne = ${s.sign}, dans l’écran : ${s.signFits}, dégagée : ${s.signClear}, affiches : ${s.rides}, dégagées : ${s.ridesClear}`,
    );
    await shot(page, '8-invitation');
    await openWall('.garage-sign');
    await mark('enseigne touchée : le mur, sur l’invitation', (s) => {
      if (!s.wall || s.panel || s.posters.length !== 2) return `mur = ${s.wall}, panneau = ${s.panel}, affiches = ${s.posters}`;
      if (!s.sub?.startsWith(`Par ${INVITEE.name} · `)) return `organisateur = ${s.sub}`;
      if (s.title !== 'Sweet spot' || s.acts !== 'join,decline,ics' || s.main !== 'J’y serai' || !s.chosen?.includes(`${INVITER} t’invite`)) return `barre = ${s.title} ${s.acts}, choisie = ${s.chosen}`;
    });
    await shot(page, '8-invite');
    await act('decline');
    await hasActs('join,ics');
    await mark('« Non merci » : plus d’invitation, « J’y serai » reste', (s) => (sent() === JSON.stringify({ decline: 'e-marc' }) && !/t’invite/.test(s.chosen) ? undefined : `envoi = ${sent()}, affiche = ${s.chosen}`));
    await closeWall();
    await mark('refusé, mur fermé : plus d’enseigne', (s) => (!s.wall && s.sign === null ? undefined : `mur = ${s.wall}, enseigne = ${s.sign}`));
    await openWall('[data-spot="rides"]');
    await act('join');
    await hasActs('invite,leave,ics');
    await mark('« J’y serai » : inscrit', (s) => (sent() === JSON.stringify({ join: 'e-marc' }) && !s.main ? undefined : `envoi = ${sent()}, bouton orange = ${s.main}`));
    await act('leave');
    await hasActs('join,ics');
    await mark('« Je n’y serai plus » : désinscrit', () => (sent() === JSON.stringify({ leave: 'e-marc' }) ? undefined : `envoi = ${sent()}`));
    await act('join');
    await hasActs('invite,leave,ics');
    try {
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), act('ics')]);
      const ics = fs.readFileSync(await download.path(), 'utf8');
      if (!/BEGIN:VCALENDAR[\s\S]*SUMMARY:Séance de groupe : Sweet spot/.test(ics)) steps.fail(`agenda du mur = ${ics.slice(0, 200)}`);
    } catch (e) {
      steps.fail(`agenda du mur : aucun fichier (${String(e.message).split('\n')[0]})`);
    }
    await closeWall();
    await waitFor(page, () => !!document.querySelector('.garage-sign:not([hidden])'));
    await mark('l’enseigne ne dit plus « t’invite »', (s) => (s.sign === 'Demain · 18:30 Sweet spot' && s.signClear ? undefined : `enseigne = ${s.sign}, dégagée : ${s.signClear}`));

    // Une salle ouverte (et la mienne après-demain) : le mur relit la liste en s'ouvrant.
    events.push(
      { ...base, id: 'e-open', name: 'Léa', friend: true, joined: true, workout: session('Endurance'), startAt: Date.now() + 8 * 60_000, riders: ['Léa', USER.displayName] },
      { ...base, id: 'e-mine', name: USER.displayName, mine: true, joined: true, workout: session('Seuil'), startAt: inDays(2, 19, 0), riders: [USER.displayName] },
    );
    await openWall('[data-spot="door"]');
    await waitFor(page, () => document.querySelectorAll('#garage-wall .wall-poster:not([hidden])').length === 4);
    await settled();
    await mark('la porte : le mur, trois sorties et « Proposer »', (s) => {
      if (!s.wall || s.posters.length !== 4 || s.posters[3] !== 'Proposer une sortie') return `affiches = ${s.posters}`;
    });
    await poster(0);
    await mark('salle ouverte sans trainer : la barre dit pourquoi, « Brancher »', (s) => {
      if (s.title !== 'Endurance' || s.acts !== 'plug,invite,ics' || s.main !== 'Brancher' || !/Connecte ton home trainer/.test(s.note ?? '')) return `barre = ${s.title} ${s.acts}, note = ${s.note}`;
      if (!/Départ/.test(s.chosen ?? '') || said().some((m) => m.type === 'groupOpen')) return `affiche = ${s.chosen}`;
    });
    await shot(page, '9-mur');
    await poster(2);
    await mark('la mienne : « Télécharger l’affiche » en orange', (s) => (s.title === 'Seuil' && s.acts === 'poster,invite,cancel,ics' && s.main === 'Télécharger l’affiche' && s.sub?.startsWith('Par toi · ') ? undefined : `barre = ${s.title} ${s.acts}, ${s.sub}`));
    await shot(page, '9-mienne');
    try {
      const got = await takePoster();
      if (got.count !== 1 || got.type !== 'image/png' || got.w !== 1080 || got.h !== 1440 || !/^ma-moulinette-\d{4}-\d{2}-\d{2}\.png$/.test(got.name)) steps.fail(`affiche = ${JSON.stringify(got)}`);
      await mark('l’affiche : une seule image de 1080 × 1440', (s) => (s.wall && s.note === (got.shared ? null : 'Affiche téléchargée.') ? undefined : `mur = ${s.wall}, note = ${s.note}`));
    } catch (e) {
      steps.fail(`affiche : aucune image (${String(e.message).split('\n')[0]})`);
    }
    // La mienne, salle ouverte : « Brancher » prend l'orange, l'affiche reste en icône et tout tient dans la barre.
    const mine = events.find((e) => e.id === 'e-mine');
    const later = mine.startAt;
    mine.startAt = Date.now() + 9 * 60_000;
    await closeWall();
    await openWall('[data-spot="door"]');
    await posterNamed('Seuil');
    await hasActs('plug,invite,cancel,poster,ics');
    await settled();
    await mark('la mienne, salle ouverte : l’affiche en icône, sans chevauchement', (s) => (s.title === 'Seuil' && s.main === 'Brancher' ? undefined : `barre = ${s.title}, bouton orange = ${s.main}`));
    await shot(page, '9-mienne-ouverte');
    mine.startAt = later;
    await closeWall();
    await openWall('[data-spot="door"]');
    await posterNamed('Seuil');
    await hasActs('poster,invite,cancel,ics');
    await act('invite');
    await waitFor(page, () => document.querySelectorAll('#garage-wall .wall-mate').length === 2);
    await mark('« Inviter » : tous mes amis, en ligne ou non', (s) => (s.wall && !s.panel && s.title === 'Inviter' && s.sub?.startsWith('Seuil · ') && s.mates === 'Zoé:Inviter,Marc:Inviter' && s.acts === 'back' ? undefined : `barre = ${s.title} · ${s.sub} ${s.acts}, amis = ${s.mates}, panneau = ${s.panel}`));
    await tap('#garage-wall .wall-mate[data-uid="u-marc"]');
    await waitFor(page, () => /Invitation envoyée/.test(document.querySelector('#garage-wall .wall-mate[data-uid="u-marc"]')?.textContent ?? ''));
    await shot(page, '9-amis');
    await mark('un ami invité : « Invitation envoyée »', (s) => (sent() === JSON.stringify({ invite: { id: 'e-mine', userId: 'u-marc' } }) && s.mates === 'Zoé:Inviter,Marc:Invitation envoyée' ? undefined : `envoi = ${sent()}, amis = ${s.mates}`));
    await page.keyboard.press('Escape');
    await hasActs('poster,invite,cancel,ics');
    await mark('Échap : retour à la sortie, le mur reste', (s) => (s.wall && s.title === 'Seuil' && !s.mates ? undefined : `mur = ${s.wall}, barre = ${s.title}, amis = ${s.mates}`));
    const before = posts.length;
    await act('cancel');
    await mark('« Annuler la sortie » : une confirmation est demandée', (s) => (s.cancel === 'Confirmer l’annulation' && posts.length === before ? undefined : `bouton = ${s.cancel}`));
    await act('cancel');
    await hasActs('');
    await mark('annulée : la barre et l’affiche le disent, la salle est prévenue', (s) => {
      if (sent() !== JSON.stringify({ cancel: 'e-mine' })) return `envoi = ${sent()}`;
      if (!/annulé/.test(s.note ?? '') || !/annulée/.test(s.chosen ?? '')) return `note = ${s.note}, affiche = ${s.chosen}`;
      if (!said().some((m) => m.type === 'eventCancelled' && m.eventId === 'e-mine')) return 'la salle n’a pas reçu « eventCancelled »';
    });
    await poster(3);
    await hasActs('back,send');
    await settled();
    await mark('« Proposer » : quatre cases au mur, l’affiche se dessine', (s) => {
      if (!s.wall || s.panel || s.main !== 'Afficher' || s.chosen) return `panneau = ${s.panel}, bouton = ${s.main}, choisie = ${s.chosen}`;
      if (!/^La salle ouvre 10 minutes avant/.test(s.hint ?? '') || !s.posters.at(-1).startsWith('Aperçu de ton affiche')) return `aide = ${s.hint}, affiches = ${s.posters}`;
    });
    await pick('Quoi', 'balade:3600');
    await mark('une balade choisie : l’aide et l’affiche suivent', (s) => (/Chacun roule avec ses watts/.test(s.hint ?? '') && /Balade libre/.test(s.posters.at(-1)) ? undefined : `aide = ${s.hint}, affiche = ${s.posters.at(-1)}`));
    await shot(page, '9-proposer');
    await pick('Jour', 2); // le premier jour possible (après les deux raccourcis), à minuit : toujours trop tôt
    await pick('Heure', '00:00');
    await act('send');
    await mark('un départ trop proche : on dit pourquoi, les choix restent', (s) => (/au moins 5 minutes/.test(s.hint ?? '') && /Balade libre/.test(s.posters.at(-1)) && s.main === 'Afficher' ? undefined : `aide = ${s.hint}`));
    await pick('Jour', 4);
    await pick('Heure', '19:00');
    await pick('Avec', 'friends');
    await act('send');
    await hasActs('poster,invite,cancel,ics');
    await mark('« Afficher » : la sortie est au mur, choisie', (s) => {
      const create = posts.at(-1)?.create;
      if (!create?.workout.freeRide || create.visibility !== 'friends' || new Date(create.startAt).getHours() !== 19) return `envoi = ${sent()}`;
      if (s.title !== 'Balade libre' || !s.chosen?.includes('Balade libre') || s.hint) return `barre = ${s.title}, choisie = ${s.chosen}, aide = ${s.hint}`;
    });
    events.splice(events.findIndex((e) => e.id === 'e-new'), 1); // la suite compte ses sorties

    // Partir tout de suite : pas d'heure à donner, et la salle est déjà ouverte.
    newId = 'e-soon';
    await poster(3);
    await hasActs('back,send');
    await pick('Jour', 'in:5');
    await settled();
    const timeShown = await page.evaluate(() => !!document.querySelector('#garage-wall .wall-plan [aria-label="Heure"]').getBoundingClientRect().width);
    await mark('« Dans 5 min » : plus d’heure à saisir, l’affiche et l’aide le disent', (s) => {
      if (timeShown) return 'la case « Heure » est restée';
      if (!/^La salle ouvre tout de suite/.test(s.hint ?? '') || !/Dans 5 min/.test(s.posters.at(-1))) return `aide = ${s.hint}, affiche = ${s.posters.at(-1)}`;
    });
    await shot(page, '9-tout-de-suite');
    // Un jour repris : la case « Heure » revient, avec ce qu'on y avait.
    await pick('Jour', 4);
    await pick('Heure', '19:00');
    await pick('Jour', 'in:5');
    await pick('Jour', 4);
    const back = await page.evaluate(() => { const c = document.querySelector('#garage-wall .wall-plan [aria-label="Heure"]'); return c.getBoundingClientRect().width ? c.value : null; });
    if (back !== '19:00') steps.fail(`heure après « Dans 5 min » = ${back}`);
    await pick('Jour', 'in:5');
    await act('send');
    await hasActs('plug,invite,cancel,poster,ics');
    await mark('partie : sa salle est ouverte, au mur', (s) => {
      const create = posts.at(-1)?.create;
      const inMin = (create?.startAt - Date.now()) / 60_000;
      if (!(inMin > 3 && inMin <= 6)) return `départ dans ${inMin} min`;
      if (s.title !== create.workout.name || s.main !== 'Brancher' || !/Départ/.test(s.chosen ?? '')) return `barre = ${s.title}, bouton = ${s.main}, affiche = ${s.chosen}`;
    });
    events.splice(events.findIndex((e) => e.id === 'e-soon'), 1);
    newId = 'e-new';
    await page.keyboard.press('Escape');
    await atRest();
    await waitFor(page, () => document.activeElement?.dataset?.spot === 'door', 10_000);
    await mark('Échap : le garage revient, le focus à la porte', (s) => (!s.wall && s.focus === 'door' ? undefined : `mur = ${s.wall}, focus = ${s.focus}`));
    await openWall('[data-spot="rides"]');
    await closeWall();
    await waitFor(page, () => document.activeElement?.dataset?.spot === 'rides', 10_000);
    await mark('la croix : le garage revient, le focus aux affiches', (s) => (!s.wall && s.focus === 'rides' ? undefined : `mur = ${s.wall}, focus = ${s.focus}`));

    // Un nom à la porte : la barre parle de l'ami.
    await waitFor(page, () => !!document.querySelector('.garage-visitor[aria-label^="Zoé"]'), 30_000);
    await openWall('.garage-visitor[aria-label^="Zoé"]');
    await mark('un nom touché : la barre parle de l’ami', (s) => (s.title === 'Zoé' && s.sub === 'en ligne' && s.acts === 'invite-friend' ? undefined : `barre = ${s.title} · ${s.sub} ${s.acts}`));
    await act('invite-friend');
    await hasActs('back,send-invite');
    await mark('« Inviter Zoé » : la sortie choisie, au mur', (s) => (s.wall && !s.panel && s.title === 'Inviter Zoé' && s.sub?.startsWith('Endurance · ') && s.main === 'Inviter' ? undefined : `barre = ${s.title} · ${s.sub}, bouton = ${s.main}, panneau = ${s.panel}`));
    await act('back');
    await hasActs('invite-friend');
    await mark('« Retour » : la barre reparle de l’amie', (s) => (s.title === 'Zoé' ? undefined : `barre = ${s.title}`));
    await act('invite-friend');
    await hasActs('back,send-invite');
    await poster(2);
    await hasActs('back,propose');
    await mark('une sortie où je ne peux pas inviter : on le dit, on peut en proposer une', (s) => (s.title === 'Inviter Zoé' && /ne peux pas inviter/.test(s.note ?? '') ? undefined : `barre = ${s.title}, note = ${s.note}`));
    await poster(0);
    await hasActs('back,send-invite');
    await act('send-invite');
    await waitFor(page, () => document.querySelector('#garage-wall .wall-btn-main')?.textContent === 'Invitation envoyée');
    await mark('invitée à la sortie choisie', () => (sent() === JSON.stringify({ invite: { id: 'e-open', userId: 'u-zoe' } }) ? undefined : `envoi = ${sent()}`));
    // Ou à une sortie qu'on propose pour elle : invitée dans la foulée.
    await poster(3);
    await hasActs('back,send');
    await pick('Jour', 4);
    await pick('Heure', '19:00');
    await act('send');
    await waitFor(page, () => /Invitation envoyée à Zoé/.test(document.querySelector('#garage-wall .wall-bar-note:not([hidden])')?.textContent ?? ''));
    await mark('proposée pour Zoé : prise, et Zoé invitée', (s) => (sent() === JSON.stringify({ invite: { id: 'e-new', userId: 'u-zoe' } }) && s.acts === 'poster,invite,cancel,ics' ? undefined : `envoi = ${sent()}, gestes = ${s.acts}, note = ${s.note}`));
    events.splice(events.findIndex((e) => e.id === 'e-new'), 1);
    await tap('#garage-wall .wall-title');
    await waitFor(page, () => !!document.getElementById('online-panel')?.open);
    await mark('le titre : tous les coureurs en ligne, le mur quitté', (s) => (s.online && !s.wall ? undefined : `en ligne = ${s.online}, mur = ${s.wall}`));
    await page.keyboard.press('Escape');
    await sleep(500);

    // Cinq sorties : deux pages, par les flèches et au doigt.
    // La salle ouverte de Léa garde sa marge jusqu'au dernier pas : partie, on n'y entrerait plus par la salle d'attente.
    events.find((e) => e.id === 'e-open').startAt = Date.now() + 8 * 60_000;
    events.push(
      { ...base, id: 'e-4', name: 'Léa', friend: true, workout: session('Bosses'), startAt: inDays(4, 9, 0), riders: ['Léa'] },
      { ...base, id: 'e-5', name: 'Léa', friend: true, workout: session('Récup'), startAt: inDays(5, 9, 0), riders: ['Léa'] },
    );
    await openWall('[data-spot="door"]');
    await waitFor(page, () => !!document.querySelector('#garage-wall .wall-arrow[data-dir="1"]:not([hidden])'));
    await mark('cinq sorties : « › » mène aux suivantes', (s) => (s.arrows === '1' && s.posters.length === 4 ? undefined : `flèches = ${s.arrows}, affiches = ${s.posters}`));
    await tap('#garage-wall .wall-arrow[data-dir="1"]');
    await settled();
    await mark('page deux : les deux dernières et « Proposer »', (s) => (s.arrows === '-1' && s.posters.length === 3 ? undefined : `flèches = ${s.arrows}, affiches = ${s.posters}`));
    await tap('#garage-wall .wall-arrow[data-dir="-1"]');
    await settled();
    const from = await page.evaluate(() => { const r = document.querySelectorAll('#garage-wall .wall-poster')[1].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 120, from.y, { steps: 5 });
    await page.mouse.up();
    await settled();
    await mark('glissé vers la gauche : la page suivante', (s) => (s.arrows === '-1' && !s.panel ? undefined : `flèches = ${s.arrows}, panneau = ${s.panel}`));
    await closeWall();

    // Avec le trainer : l'enseigne « Salle ouverte » mène à la salle d'attente.
    await tap('#connect-sim');
    await waitFor(page, () => document.getElementById('state')?.textContent === 'Connecté');
    await tap('.garage-sign');
    await waitFor(page, () => document.querySelector('[data-o="lobby"]')?.hidden === false && document.getElementById('online-panel')?.open);
    await mark('l’enseigne « Salle ouverte » : la salle d’attente du rendez-vous', (s) => {
      if (!s.lobby || s.wall) return `salle = ${s.lobby}, mur = ${s.wall}`;
      if (said().find((m) => m.type === 'groupOpen')?.eventId !== 'e-open') return 'la salle n’a pas reçu « groupOpen »';
    });
    await context.close();

    // Sans compte : ni affiches au repos ni au mur, la barre dit quoi faire.
    online = [];
    ({ context, page } = await open(false, { flat: false }));
    await waitFor(page, () => !!document.querySelector('[data-view="accueil"] .home')?.dataset.garage, 150_000);
    await sleep(1000);
    await tap('[data-spot="door"]');
    await waitFor(page, () => !!document.querySelector('#garage-wall .wall-bar-title')?.textContent);
    await waitFor(page, () => /Connecte-toi/.test(document.querySelector('#garage-wall .wall-bar-title').textContent));
    await sleep(800);
    await mark('visiteur au mur : aucune affiche, la barre dit quoi faire', (s) =>
      s.wall && !s.posters.length && !s.rides && /Connecte-toi avec Strava/.test(s.title ?? '') && !s.acts ? undefined : `affiches = ${s.posters}, barre = ${s.title} ${s.acts}`,
    );
    await shot(page, '9-visiteur');
    await context.close();
  }
  // Ce que le navigateur écrit seul en console : le 401 du visiteur, les adresses non simulées.
  const real = errors.filter((e) => !/Failed to load resource|WebSocket connection/.test(e));
  if (real.length) steps.fail(`erreurs de la page : ${real.slice(0, 3).join(' | ')}`);
  return { trace: { steps: steps.list, heard: heard.map((m) => m.type) }, failures: steps.failures };
};
