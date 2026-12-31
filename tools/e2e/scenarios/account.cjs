'use strict';
// Compte du joueur (pastille en haut à droite) contre un serveur de comptes simulé : visiteur, connexion Strava par la page
// web ou par l'app (Android), connexion de développement, nom à valider (refusé, erreur serveur, accepté), l'ordinateur de
// l'accueil et le menu du compte ailleurs, déconnexion,
// « Mes données » (pages légales, suppression du compte avec ou sans effacement de l'appareil).
const { activeProfile, openComputer, openPage, sleep, Steps } = require('../lib.cjs');

const METHODS = { strava: true, dev: true };

// Un élément « se voit » s'il a une taille, n'est ni caché ni transparent, et tient dans la fenêtre : c'est ce que perçoit le cycliste.
// (Une règle CSS qui met `display: none` sur le compte, ou le pousse hors de l'écran, passerait un simple « existe dans la page ».)
const VISIBLE = (selector) => {
  const el = document.querySelector(selector);
  if (!el) return `${selector} : absent de la page`;
  const r = el.getBoundingClientRect();
  const st = getComputedStyle(el);
  if (!r.width || !r.height || st.display === 'none' || st.visibility === 'hidden' || +st.opacity === 0) return `${selector} : caché (${Math.round(r.width)} × ${Math.round(r.height)}, display ${st.display})`;
  if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) {
    return `${selector} : déborde de l'écran (${Math.round(r.left)},${Math.round(r.top)} → ${Math.round(r.right)},${Math.round(r.bottom)} pour ${innerWidth} × ${innerHeight})`;
  }
  return null;
};

// En cas de débordement : les boîtes de l'en-tête des séances, pour savoir qui a poussé le compte hors de l'écran.
const HEADER = () => {
  const top = document.querySelector('[data-view="seances"] .home-top');
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return `${el.classList[0] ?? el.tagName} ${Math.round(r.left)}→${Math.round(r.right)} y${Math.round(r.top)}`;
  };
  return `en-tête ${box(top)} : ${[...top.children].map(box).join(' | ')}`;
};

// Chaque ligne du menu (Strava, Final Surge) tient sur une seule ligne : logo à la hauteur du texte, libellé qui ne passe pas dessous.
const ONE_LINE = (selector) => {
  const el = document.querySelector(selector);
  if (!el) return `${selector} : absent de la page`;
  const h = el.getBoundingClientRect().height;
  return h > 56 ? `${selector} : sur plusieurs lignes (${Math.round(h)} px de haut)` : null;
};

// Une carte de dialogue qui défile cache ses boutons : elle doit tenir entière à l'écran.
const NO_SCROLL = (selector) => {
  const el = document.querySelector(selector);
  if (!el) return `${selector} : absent de la page`;
  return el.scrollHeight > el.clientHeight + 1 ? `${selector} : défile (${el.scrollHeight} px de contenu pour ${el.clientHeight})` : null;
};

/** Un toucher sur un appareil tactile, un clic sur un profil à souris (le contexte du profil desktop n'a pas d'écran tactile). */
const touch = (locator, options) => (!activeProfile() || activeProfile().touch ? locator.tap(options) : locator.click(options));

module.exports = async function account({ playwright, browser, url }) {
  const steps = [];
  const failures = [];
  const errors = [];
  const log = [];

  async function scene(label, contextOptions, run) {
    const { page, errors: errs } = await openPage(browser, { viewport: { width: 1280, height: 800 }, ...contextOptions }, url);
    // Le serveur de comptes : un petit état, comme le vrai (session, nom, personnage proposé d'après Strava).
    const server = { user: null, hint: null, dismissed: 0 };
    await page.route('**/api/strava/figure-hint', async (route) => {
      if (route.request().method() === 'POST') {
        server.hint = null;
        server.dismissed++;
      }
      const body = route.request().method() === 'POST' ? { ok: true } : { figure: server.user ? server.hint : null };
      return route.fulfill({ status: server.user ? 200 : 401, contentType: 'application/json', body: JSON.stringify(server.user ? body : { error: 'not_signed_in' }) });
    });
    await page.route('**/api/auth/**', async (route) => {
      const req = route.request();
      const name = new URL(req.url()).pathname.split('/').pop();
      const body = req.method() === 'POST' ? JSON.parse(req.postData() || '{}') : {};
      const json = (status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
      if (name === 'me') return json(200, { user: server.user, methods: METHODS });
      if (name === 'dev-login') {
        server.user = { id: 'u1', displayName: body.name, nameConfirmed: false };
        return json(200, { user: server.user });
      }
      if (name === 'profile') {
        const n = String(body.displayName ?? '').trim();
        if (!n) return json(400, { error: 'invalid_name' });
        if (n === 'boom') return json(500, {});
        server.user = { ...server.user, displayName: n, nameConfirmed: true };
        return json(200, { user: server.user });
      }
      if (name === 'logout') {
        server.user = null;
        return json(200, {});
      }
      return json(404, {});
    });
    // La salle temps réel n'est pas l'affaire de ce scénario : sa connexion est refusée aussitôt.
    await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());
    await page.reload();
    await sleep(1200);

    const snapshot = (label) =>
      page.evaluate((label) => {
        const slots = [...document.querySelectorAll('.account')];
        const dialog = document.querySelector('dialog.name-dialog');
        const err = document.getElementById('name-error');
        return {
          label,
          slots: slots.length,
          hidden: slots.map((s) => s.hidden),
          classes: slots.map((s) => s.className),
          // Le texte seul : la pastille et le menu sont comparés par leur contenu visible.
          text: slots.map((s) => s.textContent.replace(/\s+/g, ' ').trim()),
          stravaHref: document.querySelector('.strava-connect')?.getAttribute('href') ?? null,
          chipLabel: document.querySelector('.account-chip')?.getAttribute('aria-label') ?? null,
          menuOpen: document.querySelector('.account-menu') ? !document.querySelector('.account-menu').hidden : null,
          nameDialogOpen: dialog?.open ?? false,
          menuLogout: !!document.querySelector('.account-menu [data-act="logout"]'),
          stravaDialogOpen: document.querySelector('dialog.strava-dialog')?.open ?? false,
          stravaDialogText: (document.querySelector('dialog.strava-dialog')?.textContent ?? '').replace(/\s+/g, ' '),
          nameValue: document.getElementById('name-input')?.value ?? null,
          figureShown: !(document.getElementById('name-figure')?.hidden ?? true),
          figurePressed: document.querySelector('#name-figure [aria-pressed="true"]')?.dataset.figure ?? null,
          figureNote: document.querySelector('#name-figure small')?.textContent ?? null,
          figureDialogOpen: document.querySelector('dialog.figure-dialog')?.open ?? false,
          wardrobeFigure: JSON.parse(localStorage.getItem('mamoulinette.wardrobe') ?? '{}').figure ?? null,
          nameError: err && !err.hidden ? err.textContent : null,
          appTry: (() => {
            try {
              return localStorage.getItem('mm.stravaAppTry') ? 'oui' : 'non';
            } catch {
              return '?';
            }
          })(),
        };
      }, label);
    const s = new Steps(snapshot);
    // Un délai large ne coûte rien quand l'état arrive ; sur un runner chargé, 5 s ne suffisaient pas à se déconnecter.
    const waitFor = async (fn, arg, ms = 30_000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        if (await page.evaluate(fn, arg)) return true;
        await sleep(100);
      }
      return false;
    };
    // Un clic sur le lien Strava ne doit pas quitter la page : on l'annule une fois les gestionnaires passés.
    await page.evaluate(() => document.addEventListener('click', (e) => e.target.closest?.('.strava-connect') && e.preventDefault()));
    try {
      await run({ page, s, sleep, waitFor, server });
    } finally {
      for (const x of s.list) steps.push({ ...x, label: `${label} · ${x.label}` });
      failures.push(...s.failures.map((f) => `${label} : ${f}`));
      // Les refus 400 et 500 du nom sont voulus : le navigateur les note en erreur de ressource.
      errors.push(...errs.filter((e) => !/Failed to load resource: the server responded with a status of (400|500)/.test(e)));
      const raw = await page.evaluate(() => document.getElementById('log')?.textContent ?? '');
      log.push(...raw.split('\n').filter((l) => /compte :/.test(l)).map((l) => `${label} · ${l.replace(/^\d\d:\d\d:\d\d\s+/, '')}`));
      await page.context().close();
    }
  }

  // Visiteur sur ordinateur : la connexion Strava passe par la page web, à chaque fois.
  // User-Agent de bureau fixé : le choix « app Strava ou page web » dépend du système, pas du profil de l'appareil testé.
  await scene('ordinateur', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36' }, async ({ page, s }) => {
    await s.mark('visiteur', { slots: (n) => n >= 1, stravaHref: '/api/auth/login' });
    await page.evaluate(() => document.querySelector('.strava-connect').click());
    await s.mark('connexion par la page web', { stravaHref: '/api/auth/login', appTry: 'non' });
  });

  // Android : la première fois par l'app Strava, puis (essai récent sans session) par la page web.
  await scene(
    'Android',
    { userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36' },
    async ({ page, s }) => {
      await page.evaluate(() => document.querySelector('.strava-connect').click());
      await s.mark('premier essai : par l’app', { stravaHref: '/api/auth/login?via=app', appTry: 'oui' });
      await page.evaluate(() => document.querySelector('.strava-connect').click());
      await s.mark('essai récent : par la page web', { stravaHref: '/api/auth/login', appTry: 'non' });
    },
  );

  // Connexion de développement, nom à valider, menu, déconnexion.
  await scene('développement', {}, async ({ page, s, sleep, waitFor }) => {
    await page.evaluate(() => document.querySelector('.account-dev').click());
    await waitFor(() => document.querySelector('dialog.name-dialog')?.open);
    await s.mark('connecté : le nom est à valider', { nameDialogOpen: true, nameValue: 'Bloc test' });
    // Vide : refusé par le serveur, puis une erreur du serveur, puis accepté.
    await page.evaluate(() => {
      document.getElementById('name-input').value = '   ';
      document.getElementById('name-save').click();
    });
    await waitFor(() => !document.getElementById('name-error').hidden);
    await s.mark('nom vide refusé', { nameDialogOpen: true, nameError: (e) => /1 à 32/.test(e ?? '') });
    await page.evaluate(() => {
      document.getElementById('name-input').value = 'boom';
      document.getElementById('name-save').click();
    });
    await waitFor(() => /Enregistrement impossible/.test(document.getElementById('name-error').textContent) && !document.getElementById('name-error').hidden);
    await s.mark('erreur du serveur', { nameDialogOpen: true, nameError: (e) => /Enregistrement impossible/.test(e ?? '') });
    await page.evaluate(() => {
      document.getElementById('name-input').value = 'Tom L.';
      document.getElementById('name-save').click();
    });
    await waitFor(() => !document.querySelector('dialog.name-dialog').open);
    await sleep(300);
    await s.mark('nom accepté', { nameDialogOpen: false, chipLabel: 'Compte de Tom L.' });

    // Sur l'accueil, ces gestes sont ceux de l'ordinateur : « Changer de nom » (réouvre la boîte), puis la carte Strava.
    await openComputer(page);
    await touch(page.locator('#garage-computer [data-journey="name"]'));
    await waitFor(() => document.querySelector('dialog.name-dialog')?.open);
    await s.mark('changer de nom', { nameDialogOpen: true, nameValue: 'Tom L.', menuOpen: false });
    await page.evaluate(() => document.getElementById('name-later').click());
    await s.mark('le menu n’a pas de bouton de déconnexion direct', (snap) => (snap.menuLogout ? 'un bouton « Se déconnecter » est resté dans le menu' : undefined));
    await touch(page.locator('#garage-computer [data-service="strava"]'));
    await waitFor(() => document.querySelector('dialog.strava-dialog')?.open);
    await s.mark('carte Strava : sa fenêtre', { stravaDialogOpen: true, menuOpen: false, stravaDialogText: /Strava connecté[\s\S]*Tom L\./ });
    await page.evaluate(() => document.getElementById('strava-logout').click());
    await waitFor(() => document.querySelector('.strava-connect'));
    await s.mark('déconnecté', { stravaHref: '/api/auth/login', nameDialogOpen: false, stravaDialogOpen: false });
  });

  // Une coureuse : Strava suggère le personnage féminin. Compte neuf : la fenêtre du nom le présélectionne, tient sans
  // défilement, et « Valider » le porte ; au rechargement, plus rien n'est proposé.
  await scene('coureuse, compte neuf', {}, async ({ page, s, sleep, waitFor, server }) => {
    server.hint = 'f';
    await page.evaluate(() => document.querySelector('.account-dev').click());
    await waitFor(() => document.querySelector('dialog.name-dialog')?.open);
    await waitFor(() => !document.getElementById('name-figure').hidden, undefined);
    await s.mark('le personnage féminin est proposé', { nameDialogOpen: true, figureShown: true, figurePressed: 'f', figureNote: /Strava/ });
    for (const selector of ['#name-figure button[data-figure="m"]', '#name-figure button[data-figure="f"]', '#name-save']) {
      const problem = await page.evaluate(VISIBLE, selector);
      if (problem) s.fail(`« fenêtre du nom » : ${problem}`);
    }
    const scroll = await page.evaluate(NO_SCROLL, 'dialog.name-dialog .name-card');
    if (scroll) s.fail(`« fenêtre du nom » : ${scroll}`);
    // « Homme », puis « Femme » de nouveau : la bascule suit le toucher.
    await touch(page.locator('#name-figure button[data-figure="m"]'));
    await s.mark('Homme touché', { figurePressed: 'm' });
    await touch(page.locator('#name-figure button[data-figure="f"]'));
    await page.evaluate(() => {
      document.getElementById('name-input').value = 'Léa M.';
      document.getElementById('name-save').click();
    });
    await waitFor(() => !document.querySelector('dialog.name-dialog').open);
    await sleep(500);
    await s.mark('nom et personnage gardés', { nameDialogOpen: false, wardrobeFigure: 'f', chipLabel: 'Compte de Léa M.' });
    if (server.dismissed !== 1) s.fail(`« nom et personnage gardés » : question close ${server.dismissed} fois, attendu 1`);
    await page.reload();
    await sleep(2500);
    await s.mark('au rechargement, plus de proposition', { nameDialogOpen: false, figureDialogOpen: false, wardrobeFigure: 'f' });
  });

  // Compte déjà ouvert avant la proposition : une petite fenêtre, entière à l'écran ; « Essayer » porte le personnage féminin.
  await scene('coureuse, compte déjà ouvert', {}, async ({ page, s, sleep, waitFor, server }) => {
    server.user = { id: 'u2', displayName: 'Léa M.', nameConfirmed: true };
    server.hint = 'f';
    await page.reload();
    await waitFor(() => document.querySelector('dialog.figure-dialog')?.open, undefined);
    await s.mark('« Une cycliste au départ ? »', { figureDialogOpen: true, nameDialogOpen: false, wardrobeFigure: null });
    for (const selector of ['dialog.figure-dialog h2', 'dialog.figure-dialog .fc-pair', 'dialog.figure-dialog button[value="f"]', 'dialog.figure-dialog button[value="m"]']) {
      const problem = await page.evaluate(VISIBLE, selector);
      if (problem) s.fail(`« Une cycliste au départ ? » : ${problem}`);
    }
    const scroll = await page.evaluate(NO_SCROLL, 'dialog.figure-dialog .rider-card');
    if (scroll) s.fail(`« Une cycliste au départ ? » : ${scroll}`);
    await touch(page.locator('dialog.figure-dialog button[value="f"]'));
    await sleep(500);
    await s.mark('« Essayer »', { figureDialogOpen: false, wardrobeFigure: 'f' });
    if (server.dismissed !== 1) s.fail(`« Essayer » : question close ${server.dismissed} fois, attendu 1`);
  });

  // Séances, visiteur : sur une fenêtre large (ordinateur, Mac, iPad), l'en-tête tient sur une ligne et le bouton Strava comme
  // la mention légale se lisent en entier. Elle était sortie par la gauche de l'écran, sous un bouton passé à la ligne.
  await scene('séances, visiteur', {}, async ({ page, s, sleep, waitFor }) => {
    const goToSeances = async () => {
      await page.evaluate(() => (location.hash = '#seances'));
      await waitFor(() => !document.querySelector('[data-view="seances"]').hidden);
      // La feuille de style de l'écran vient avec l'éditeur, chargé à la demande (ui/editor/lazy-editor.ts) : on mesure
      // l'écran habillé. Safari n'a pas `requestIdleCallback`, l'éditeur n'y arrive qu'1,5 s après le lancement.
      await waitFor(() => getComputedStyle(document.querySelector('[data-view="seances"] .sea')).display === 'grid');
      await sleep(300);
    };
    const whole = async (label) => {
      for (const selector of ['[data-view="seances"] .strava-connect', '[data-view="seances"] .account-legal']) {
        const problem = await page.evaluate(VISIBLE, selector);
        if (problem) s.fail(`« ${label} » : ${problem} — ${await page.evaluate(HEADER)}`);
      }
    };
    await goToSeances();
    // Sur un téléphone couché, l'en-tête est un rail de 54 px qui n'a pas la place du bouton (vérifié plus bas).
    if (await page.evaluate(() => matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches)) return;
    // En développement, la pastille porte un second bouton et passe seule à la ligne : elle y reste entière.
    await whole('séances, compte passé à la ligne');

    // Chez le cycliste, il n'y a que le bouton Strava : tout tient sur la ligne de la marque.
    await page.route('**/api/auth/me', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: null, methods: { strava: true } }) }));
    await page.reload();
    await sleep(1200);
    await goToSeances();
    await whole('séances, visiteur');
    const drop = await page.evaluate(() => {
      const middle = (sel) => {
        const r = document.querySelector(`[data-view="seances"] ${sel}`).getBoundingClientRect();
        return r.top + r.height / 2;
      };
      return Math.round(middle('.account') - middle('.home-brand'));
    });
    if (Math.abs(drop) > 24) s.fail(`« séances, visiteur » : le compte est passé à la ligne (${drop} px sous la marque)`);
  });

  // iPhone couché en plein écran (844 × 390, sans bordures) : sur chaque écran qui porte le compte, le bouton Strava et le menu
  // (Final Surge) restent à portée. Une règle de l'accueil pour téléphone les avait cachés : on regarde ce que l'écran montre.
  const phone = {
    ...playwright.devices['iPhone 13 landscape'],
    viewport: { width: 844, height: 390 },
    screen: { width: 844, height: 390 },
  };
  await scene('iPhone couché', phone, async ({ page, s, sleep, waitFor }) => {
    const seen = async (label, selectors) => {
      for (const selector of selectors) {
        const problem = await page.evaluate(VISIBLE, selector);
        if (problem) s.fail(`« ${label} » : ${problem}`);
      }
    };
    const goTo = async (view) => {
      await page.evaluate((v) => (location.hash = `#${v}`), view);
      await waitFor((v) => !document.querySelector(`[data-view="${v}"]`).hidden, view);
      await sleep(300);
      await openComputer(page); // sur l'accueil, le compte est dans l'ordinateur du garage
    };

    // Visiteur. Accueil et Appareils portent le bouton Strava. Sur Séances, le rail de 54 px n'a pas la place de le loger
    // (account.css : « sans compte, rien dans le rail ») : on s'y connecte depuis un autre écran, rien à vérifier ici.
    for (const view of ['accueil', 'appareils']) {
      await goTo(view);
      await seen(`${view}, visiteur : bouton Strava`, [`[data-view="${view}"] .account .strava-connect`]);
    }
    if (s.failures.length) return; // bouton caché : la suite de la scène n'aurait plus de sens

    // Connexion de développement (le bouton Strava mène hors de la page), puis le nom.
    await page.evaluate(() => document.querySelector('[data-view="appareils"] .account-dev').click());
    await waitFor(() => document.querySelector('dialog.name-dialog')?.open);
    await page.evaluate(() => {
      document.getElementById('name-input').value = 'Tom L.';
      document.getElementById('name-save').click();
    });
    await waitFor(() => !document.querySelector('dialog.name-dialog').open);
    await sleep(300);

    // Connecté, sur l'accueil : le trajet de l'ordinateur ; la carte Strava ouvre son sous-menu, entier à l'écran.
    await goTo('accueil');
    await seen('accueil, connecté : le trajet', ['strava', 'final-surge', 'trainingpeaks'].map((id) => `#garage-computer [data-service="${id}"]`).concat('#garage-computer [data-journey="data"]'));
    if (s.failures.length) return; // cartes introuvables : inutile d'essayer de les toucher
    await touch(page.locator('#garage-computer [data-service="strava"]'));
    await sleep(300);
    await seen('accueil, sous-menu Strava', ['dialog.strava-dialog', 'dialog.strava-dialog #strava-logout', 'dialog.strava-dialog #strava-close']);
    if (s.failures.length) return;
    await touch(page.locator('#strava-close'));
    await sleep(200);

    // Ailleurs : la pastille, puis le menu ouvert au toucher, entièrement dans l'écran, avec Final Surge.
    for (const view of ['appareils', 'seances']) {
      await goTo(view);
      const root = `[data-view="${view}"]`;
      await seen(`${view}, connecté : pastille du compte`, [`${root} .account .account-chip`]);
      if (s.failures.length) return; // pastille introuvable : inutile d'essayer de la toucher
      await touch(page.locator(`${root} .account-chip`));
      await sleep(300);
      await seen(`${view}, menu du compte ouvert`, [`${root} .account-menu`, `${root} .account-menu [data-act="final-surge"]`, `${root} .account-menu [data-act="trainingpeaks"]`, `${root} .account-menu [data-act="strava"]`, `${root} .account-menu .account-menu-strava .strava-mark`]);
      if (await page.evaluate((r) => !!document.querySelector(`${r} .account-menu [data-act="logout"]`), root)) s.fail(`« ${view}, menu du compte ouvert » : un bouton « Se déconnecter » est resté dans le menu`);
      for (const row of ['.account-menu-strava', '.account-menu-final-surge', '.account-menu-trainingpeaks']) {
        const problem = await page.evaluate(ONE_LINE, `${root} ${row}`);
        if (problem) s.fail(`« ${view}, menu du compte ouvert » : ${problem}`);
      }
      // Les services se suivent, Nolio compris ; « Mes données » ferme la liste.
      const rows = await page.evaluate((r) => [...document.querySelectorAll(`${r} .account-menu [data-act]`)].map((b) => b.dataset.act), root);
      if (rows.at(-1) !== 'data') s.fail(`« ${view}, menu du compte ouvert » : « Mes données » n’est pas la dernière ligne (${rows.join(', ')})`);
      const strava = await page.evaluate((r) => document.querySelector(`${r} .account-menu-strava`)?.textContent.trim(), root);
      if (strava !== 'Strava connecté') s.fail(`« ${view}, menu du compte ouvert » : ligne Strava = ${JSON.stringify(strava)}, attendu « Strava connecté »`);
      // La ligne Strava ouvre son sous-menu : infos et déconnexion, entiers dans l'écran.
      await touch(page.locator(`${root} .account-menu [data-act="strava"]`));
      await sleep(300);
      await seen(`${view}, sous-menu Strava`, ['dialog.strava-dialog', 'dialog.strava-dialog #strava-logout', 'dialog.strava-dialog #strava-close']);
      if (s.failures.length) return; // sous-menu absent : rien à fermer
      await touch(page.locator('#strava-close'));
      await sleep(200);
    }
  });

  // « Mes données » et la suppression du compte, sur l'appareil du profil demandé ; puis les deux pages légales.
  await scene('mes données', {}, async ({ page, s, sleep, waitFor, server }) => {
    const seen = async (label, selectors) => {
      for (const selector of selectors) {
        const problem = await page.evaluate(VISIBLE, selector);
        if (problem) s.fail(`« ${label} » : ${problem}`);
      }
      if (selectors.some((x) => x.includes('.data-dialog'))) {
        const scroll = await page.evaluate(NO_SCROLL, 'dialog.data-dialog .data-card');
        if (scroll) s.fail(`« ${label} » : ${scroll}`);
      }
    };
    // Le serveur qui efface : une panne d'abord ; l'effacement, avec un service qu'il n'a pas pu prévenir ; enfin un
    // effacement dont la confirmation se perd en route. `gate` retient la réponse tant qu'on ne la libère pas.
    const deletions = [];
    let answer = 'panne';
    let gate;
    await page.route('**/api/account/delete', async (route) => {
      deletions.push(route.request().method());
      await gate;
      if (answer !== 'panne') server.user = null;
      if (answer !== 'effacé') return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ deleted: true, notNotified: ['garmin'] }) });
    });
    const home = '[data-view="accueil"]';
    const signIn = async () => {
      await page.evaluate((h) => document.querySelector(`${h} .account-dev`).click(), home);
      await waitFor(() => document.querySelector('dialog.name-dialog')?.open);
      await page.evaluate(() => {
        document.getElementById('name-input').value = 'Tom L.';
        document.getElementById('name-save').click();
      });
      await waitFor(() => !document.querySelector('dialog.name-dialog').open);
      await sleep(300);
    };
    const openData = async () => {
      await openComputer(page);
      await touch(page.locator('#garage-computer [data-journey="data"]'));
      await waitFor(() => document.querySelector('dialog.data-dialog')?.open);
      await sleep(200);
    };
    const step = () => page.evaluate(() => document.querySelector('.data-step:not([hidden])')?.dataset.step ?? null);
    const expectStep = async (label, want) => {
      const got = await step();
      if (got !== want) s.fail(`« ${label} » : étape ${got}, attendu ${want}`);
    };

    await openComputer(page);
    await seen('visiteur : liens légaux sous le bouton Strava', [`${home} .account .strava-connect`, `${home} .account .account-legal a`]);
    await page.evaluate(() => localStorage.setItem('mamoulinette.e2e-temoin', '1'));
    await signIn();
    await openData();
    await expectStep('mes données', 'info');
    await seen('mes données', ['dialog.data-dialog #data-delete', 'dialog.data-dialog #data-close', 'dialog.data-dialog .data-links li:last-child a']);
    const links = await page.evaluate(() => [...document.querySelectorAll('dialog.data-dialog .data-links a')].map((a) => `${a.getAttribute('href')} ${a.target}`));
    const expected = ['/confidentialite.html _blank', '/conditions.html _blank', 'https://www.strava.com/settings/apps _blank'];
    if (JSON.stringify(links) !== JSON.stringify(expected)) s.fail(`« mes données » : liens ${JSON.stringify(links)}`);
    if (s.failures.length) return; // fenêtre absente ou mal formée : la suite n'aurait plus de sens

    // Demander, renoncer, redemander ; une panne n'efface rien et le dit.
    await touch(page.locator('#data-delete'));
    await expectStep('confirmation', 'confirm');
    await seen('confirmation', ['dialog.data-dialog #data-confirm', 'dialog.data-dialog #data-cancel', 'dialog.data-dialog #data-erase']);
    await touch(page.locator('#data-cancel'));
    await expectStep('renoncement', 'info');
    if (deletions.length) s.fail('« renoncement » : une suppression est partie sans confirmation');
    await touch(page.locator('#data-delete'));
    await touch(page.locator('#data-confirm'));
    await waitFor(() => !document.getElementById('data-error').hidden);
    await expectStep('panne', 'confirm');
    await seen('panne', ['dialog.data-dialog #data-error', 'dialog.data-dialog #data-confirm']);

    // L'effacement, en gardant l'appareil.
    answer = 'effacé';
    await touch(page.locator('#data-confirm'));
    await waitFor(() => document.querySelector('.data-step[data-step="done"]:not([hidden])'));
    await expectStep('compte supprimé', 'done');
    await seen('compte supprimé', ['dialog.data-dialog #data-left', 'dialog.data-dialog #data-done']);
    const left = await page.evaluate(() => document.getElementById('data-left').textContent);
    if (!/Garmin Connect/.test(left)) s.fail(`« compte supprimé » : service non prévenu non nommé (${left})`);
    await touch(page.locator('#data-done'));
    await waitFor(() => !document.querySelector('dialog.data-dialog').open);
    await sleep(300);
    await openComputer(page);
    await seen('après suppression : visiteur', [`${home} .account .strava-connect`]);
    const kept = await page.evaluate(() => ({ temoin: localStorage.getItem('mamoulinette.e2e-temoin'), owner: JSON.parse(localStorage.getItem('mamoulinette.sync') ?? '{}').owner ?? null }));
    if (kept.temoin !== '1' || kept.owner !== null) s.fail(`« après suppression » : appareil ${JSON.stringify(kept)}, attendu gardé et sans propriétaire`);

    // L'effacement avec l'appareil : à la fermeture, l'application repart à neuf.
    await signIn();
    await openData();
    await touch(page.locator('#data-delete'));
    await touch(page.locator('#data-erase'));
    answer = 'perdu';
    let release;
    gate = new Promise((resolve) => (release = resolve));
    await touch(page.locator('#data-confirm'));
    await waitFor(() => document.getElementById('data-confirm').disabled);
    // Pendant l'effacement, Échap ne referme pas la fenêtre, même pressé deux fois.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await sleep(300);
    if (!(await page.evaluate(() => document.querySelector('dialog.data-dialog').open))) s.fail('« effacement en cours » : Échap a refermé la fenêtre');
    release();
    // Confirmation perdue : la session n'existe plus, le compte est tenu pour effacé.
    await waitFor(() => document.querySelector('dialog.data-dialog[open] .data-step[data-step="done"]:not([hidden])'));
    await expectStep('confirmation perdue', 'done');
    const reloaded = page.waitForEvent('load', { timeout: 30_000 });
    // Si le toucher échoue, c'est son erreur qui doit sortir, pas celle de cette attente abandonnée.
    reloaded.catch(() => {});
    // Le clic recharge la page et l'attend : sur le runner mac, cela dépasse les 5 s d'un geste ordinaire.
    await touch(page.locator('#data-done'), { timeout: 30_000 });
    await reloaded;
    await sleep(1200);
    const wiped = await page.evaluate(() => localStorage.getItem('mamoulinette.e2e-temoin'));
    if (wiped !== null) s.fail('« appareil effacé » : le témoin est resté dans le navigateur');
    await openComputer(page);
    await seen('appareil effacé : visiteur', [`${home} .account .strava-connect`]);
    if (deletions.some((m) => m !== 'POST')) s.fail(`« mes données » : méthodes ${deletions.join(', ')}`);

    // Les pages légales s'ouvrent d'elles-mêmes (pas l'application), sans défiler en largeur.
    for (const [path, title] of [['/confidentialite.html', 'Politique de confidentialité'], ['/conditions.html', 'Conditions d’utilisation']]) {
      await page.goto(new URL(path, url).href, { waitUntil: 'load' });
      const got = await page.evaluate(() => ({ h1: document.querySelector('h1')?.textContent, wide: document.documentElement.scrollWidth > innerWidth + 1 }));
      if (got.h1 !== title || got.wide) s.fail(`« ${path} » : ${JSON.stringify(got)}`);
    }
  });

  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps, log }, failures };
};
