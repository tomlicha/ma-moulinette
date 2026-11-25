'use strict';
// Fenêtres d'intégration du menu du compte (Final Surge, TrainingPeaks) contre un serveur simulé : chargement à la première
// ouverture seulement, connexion refusée puis acceptée, bilan de l'import, séance rangée dans la bibliothèque, resynchronisation
// sans changement, déconnexion, mot de passe jamais gardé. Le serveur est simulé à la main : sa fidélité au vrai Worker est
// l'affaire du test de contrat (src/integration/trainingpeaks-contract.test.ts), pas de ce scénario.
const { openPage, sleep, Steps, activeProfile } = require('../lib.cjs');

const PASSWORD = 'mot-de-passe-secret-e2e';
const TODAY = new Date().toISOString().slice(0, 10);

module.exports = async function integrations({ browser, url }) {
  const { page, errors: pageErrors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);

  // Le serveur simulé : compte connecté, deux intégrations, et la liste de tout ce que la page lui a envoyé.
  const server = { fs: { connected: false }, tp: { connected: false }, calls: [] };
  const json = (route, status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  await page.route('**/api/auth/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (name === 'me') return json(route, 200, { user: { id: 'u1', displayName: 'Testeur', nameConfirmed: true }, methods: { strava: true, dev: true } });
    return json(route, 200, {});
  });
  await page.route('**/api/integrations/**', (route) => {
    const req = route.request();
    const [, , , provider, name] = new URL(req.url()).pathname.split('/');
    const state = provider === 'trainingpeaks' ? server.tp : server.fs;
    const body = req.method() === 'POST' ? JSON.parse(req.postData() || '{}') : {};
    server.calls.push({ provider, name, method: req.method(), csrf: !!req.headers()['x-mamoulinette'], body });
    if (name === 'status') return json(route, 200, { connected: state.connected });
    if (name === 'connect') {
      if (body.password !== PASSWORD) return json(route, 401, { error: 'Connexion refusée : identifiant ou mot de passe incorrect.' });
      state.connected = true;
      return json(route, 200, { connected: true });
    }
    if (name === 'disconnect') {
      state.connected = false;
      return json(route, 200, { connected: false });
    }
    if (name === 'workouts') {
      const workoutProvider = provider === 'trainingpeaks' ? 'trainingpeaks' : 'final-surge';
      return json(route, 200, {
        workouts: [{
          workout: { name: 'Seuil 3x10', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.95, to: 0.95 } }], messages: [], warnings: [] },
          source: { provider: workoutProvider, workoutKey: '11', scheduledAt: TODAY },
        }],
        errors: [],
      });
    }
    return json(route, 404, {});
  });
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());
  // Toucher « à la Safari » (iPad, iPhone, Mac) : un bouton touché ne prend pas le focus, et celui du bouton précédent s'en
  // va sans destinataire (`relatedTarget` nul). Chromium, lui, focalise le bouton cliqué : sans cette émulation, le menu
  // qui se refermait au `focusout` passait inaperçu (sur iPad, « Connecter TrainingPeaks » n'ouvrait rien). Valable pour tout le scénario.
  // Avec `--browser webkit`, le moteur de Safari a ce comportement de lui-même : pas d'émulation.
  // Sur Android (Pixel 9), Chrome focalise le bouton touché : pas d'émulation non plus.
  if (browser.browserType().name() === 'chromium' && activeProfile()?.name !== 'pixel9') await page.addInitScript(() => {
    document.addEventListener('mousedown', (e) => {
      if (!(e.target instanceof Element) || !e.target.closest('button')) return;
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }, true);
  });
  const loaded = [];
  page.on('request', (r) => /(trainingpeaks|final-surge)-dialog/.test(r.url()) && loaded.push(r.url().split('/').pop()?.split('?')[0]));
  await page.reload();
  await page.locator('.account-chip:visible').first().waitFor();

  const snapshot = (label) =>
    page.evaluate(([label, loaded]) => {
      const dialog = (id) => {
        const d = document.querySelector(`dialog[aria-labelledby="${id}"]`);
        if (!d) return null;
        return {
          open: d.open,
          credentialsHidden: d.querySelector('.fs-credentials')?.hidden,
          connectedHidden: d.querySelector('.fs-connected')?.hidden,
          status: d.querySelector('.fs-status')?.textContent.trim() ?? '',
          errors: [...d.querySelectorAll('.fs-errors li')].map((li) => li.textContent),
          // Logo TrainingPeaks (masque CSS) : présent avec une vraie taille dans le titre et sur le bouton.
          marks: [...d.querySelectorAll('.tp-logo, .tp-mark')].map((m) => { const r = m.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; }),
          loginField: (d.querySelector('input[name="username"]') ?? d.querySelector('input[name="email"]'))?.type ?? null,
          password: d.querySelector('input[name="password"]')?.value ?? null,
        };
      };
      let library = [];
      try {
        library = JSON.parse(localStorage.getItem('mamoulinette.workouts') || '[]');
      } catch {
        /* bibliothèque illisible : compte zéro */
      }
      const dump = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
      return {
        label,
        tp: dialog('trainingpeaks-title'),
        fs: dialog('final-surge-title'),
        tpDialogsInPage: document.querySelectorAll('dialog[aria-labelledby="trainingpeaks-title"]').length,
        fsDialogsInPage: document.querySelectorAll('dialog[aria-labelledby="final-surge-title"]').length,
        loadedChunks: loaded,
        // Les trois exemplaires du menu (un par écran) doivent dire la même chose.
        menuTp: [...new Set([...document.querySelectorAll('.account-menu [data-act="trainingpeaks"]')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()))].join(' | '),
        menuFs: [...new Set([...document.querySelectorAll('.account-menu [data-act="final-surge"]')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()))].join(' | '),
        tpWorkouts: library.filter((w) => w.source?.provider === 'trainingpeaks').length,
        storageHoldsPassword: dump.includes('mot-de-passe-secret-e2e'),
      };
    }, [label, loaded]);

  const s = new Steps(snapshot);
  const waitFor = async (fn, ms = 5000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await fn()) return true;
      await sleep(100);
    }
    return false;
  };
  const state = async () => snapshot('attente');
  const openFromMenu = async (act) => {
    await page.locator('.account-chip:visible').first().click();
    await page.locator(`.account-menu:visible [data-act="${act}"]`).click();
  };
  const closeDialog = async () => {
    await page.locator('dialog[open] [data-act="close"]').click();
    await waitFor(async () => !(await page.locator('dialog[open]').count()));
  };
  const menuLabel = async (act) => {
    await page.locator('.account-chip:visible').first().click();
    const label = await page.locator(`.account-menu:visible [data-act="${act}"]`).textContent();
    await page.keyboard.press('Escape');
    return label.replace(/\s+/g, ' ').trim();
  };

  // Le logo TrainingPeaks du menu : le fichier est servi, et il s'affiche (masque appliqué, taille non nulle).
  const menuMark = async () => {
    await page.locator('.account-chip:visible').first().click();
    const found = await page.evaluate(async () => {
      const el = document.querySelector('.account-menu:not([hidden]) .tp-logo');
      const st = el && getComputedStyle(el);
      const r = el?.getBoundingClientRect();
      const file = await fetch('/trainingpeaks/trainingpeaks-logo.svg');
      return { file: file.ok && /svg/.test(file.headers.get('content-type') ?? ''), mask: st ? st.backgroundImage : '', width: r?.width ?? 0, height: r?.height ?? 0 };
    });
    await page.keyboard.press('Escape');
    return found;
  };

  try {
    // Avant tout clic, aucune fenêtre n'existe et leur code n'est pas chargé : elles ne pèsent pas sur le lancement.
    await s.mark('avant le premier clic', { menuTp: 'Connecter TrainingPeaks', menuFs: 'Connecter Final Surge', tpDialogsInPage: 0, fsDialogsInPage: 0, loadedChunks: (c) => c.length === 0 });

    // Le menu se referme au toucher hors du compte, mais pas au toucher d'une de ses lignes (le clic doit l'atteindre).
    const menuOpen = () => page.locator('.account-menu:visible').count().then((n) => n > 0);
    await page.locator('.account-chip:visible').first().click();
    if (!(await menuOpen())) s.fail('menu : la pastille ne l\'ouvre pas');
    await page.mouse.click(5, 790);
    await waitFor(async () => !(await menuOpen()));
    if (await menuOpen()) s.fail('menu : un toucher hors du compte ne le referme pas');

    // TrainingPeaks : première ouverture.
    await openFromMenu('trainingpeaks');
    await waitFor(async () => (await state()).tp?.open);
    await s.mark('TrainingPeaks, première ouverture', {
      tp: (d) => d?.open === true && d.credentialsHidden === false && d.connectedHidden === true && d.loginField === 'text'
        && d.marks.length === 2 && d.marks.every((m) => { const [w, h] = m.split('x').map(Number); return w >= 60 && h >= 14; }),
      tpDialogsInPage: 1,
      loadedChunks: (c) => c.some((x) => /trainingpeaks-dialog/.test(x)) && !c.some((x) => /final-surge-dialog/.test(x)),
    });

    // Mauvais mot de passe : l'erreur s'affiche, le formulaire reste, rien n'est gardé.
    await page.locator('dialog[open] input[name="username"]').fill('athlete42');
    await page.locator('dialog[open] input[name="password"]').fill('mauvais');
    await page.locator('dialog[open] [data-act="connect"]').click();
    await waitFor(async () => /incorrect/.test((await state()).tp?.status ?? ''));
    await s.mark('TrainingPeaks, mot de passe refusé', {
      tp: (d) => d?.credentialsHidden === false && d.connectedHidden === true && /incorrect/.test(d.status),
      tpWorkouts: 0,
    });

    // Bon mot de passe : connecté, bilan, séance dans la bibliothèque, mot de passe effacé du champ.
    await page.locator('dialog[open] input[name="password"]').fill(PASSWORD);
    await page.locator('dialog[open] [data-act="connect"]').click();
    await waitFor(async () => /créée/.test((await state()).tp?.status ?? ''));
    await s.mark('TrainingPeaks, connecté et importé', {
      tp: (d) => d?.credentialsHidden === true && d.connectedHidden === false && /1 créée\(s\)/.test(d.status) && d.password === '',
      tpWorkouts: 1,
      // Le menu suit tout de suite, sans rechargement ; Final Surge, lui, reste à connecter.
      menuTp: 'TrainingPeaks connecté',
      menuFs: 'Connecter Final Surge',
    });

    // Resynchroniser : rien ne change, aucun doublon.
    await page.locator('dialog[open] [data-act="sync"]').click();
    await waitFor(async () => /1 inchangée\(s\)/.test((await state()).tp?.status ?? ''));
    await s.mark('TrainingPeaks, deuxième synchronisation', { tp: (d) => /0 créée\(s\), 0 mise\(s\) à jour, 1 inchangée\(s\)/.test(d?.status ?? ''), tpWorkouts: 1 });

    // Fermer puis rouvrir depuis le menu : la même fenêtre, pas une seconde.
    await closeDialog();
    await openFromMenu('trainingpeaks');
    await waitFor(async () => (await state()).tp?.open);
    await s.mark('TrainingPeaks, rouverte', { tp: (d) => d?.open === true && d.connectedHidden === false, tpDialogsInPage: 1 });

    // Déconnecter : le formulaire revient.
    await page.locator('dialog[open] [data-act="disconnect"]').click();
    await waitFor(async () => (await state()).tp?.credentialsHidden === false);
    await s.mark('TrainingPeaks, déconnecté', {
      tp: (d) => d?.credentialsHidden === false && d.connectedHidden === true && /déconnecté/.test(d.status),
      menuTp: 'Connecter TrainingPeaks',
    });
    await closeDialog();

    // Final Surge : même chargement à la première ouverture, même réouverture sans doublon.
    await openFromMenu('final-surge');
    await waitFor(async () => (await state()).fs?.open);
    await s.mark('Final Surge, première ouverture', {
      fs: (d) => d?.open === true && d.credentialsHidden === false && d.loginField === 'email',
      fsDialogsInPage: 1,
      loadedChunks: (c) => c.some((x) => /final-surge-dialog/.test(x)),
    });
    await closeDialog();
    await openFromMenu('final-surge');
    await waitFor(async () => (await state()).fs?.open);
    await s.mark('Final Surge, rouverte', { fs: (d) => d?.open === true, fsDialogsInPage: 1 });

    // Connexion Final Surge : refusée (le formulaire reste), puis acceptée (bilan, séance rangée, menu à jour).
    await page.locator('dialog[open] input[name="email"]').fill('athlete@example.com');
    await page.locator('dialog[open] input[name="password"]').fill('mauvais');
    await page.locator('dialog[open] [data-act="connect"]').click();
    await waitFor(async () => /incorrect/.test((await state()).fs?.status ?? ''));
    await s.mark('Final Surge, mot de passe refusé', { fs: (d) => d?.credentialsHidden === false && d.connectedHidden === true && /incorrect/.test(d.status) });
    await page.locator('dialog[open] input[name="password"]').fill(PASSWORD);
    await page.locator('dialog[open] [data-act="connect"]').click();
    await waitFor(async () => /créée/.test((await state()).fs?.status ?? ''));
    await s.mark('Final Surge, connecté et importé', {
      fs: (d) => d?.credentialsHidden === true && d.connectedHidden === false && /1 créée\(s\)/.test(d.status) && d.password === '',
      menuFs: 'Final Surge connecté',
      menuTp: 'Connecter TrainingPeaks',
    });
    await page.locator('dialog[open] [data-act="disconnect"]').click();
    await waitFor(async () => (await state()).fs?.credentialsHidden === false);
    await s.mark('Final Surge, déconnecté', { fs: (d) => d?.credentialsHidden === false && /déconnecté/.test(d.status), menuFs: 'Connecter Final Surge' });
    await closeDialog();

    // Rechargement avec TrainingPeaks connecté : le menu le dit, la séance est déjà là, et rien n'est resynchronisé en double.
    server.tp.connected = true;
    await page.reload();
    await page.locator('.account-chip:visible').first().waitFor();
    await waitFor(async () => server.calls.some((c) => c.provider === 'trainingpeaks' && c.name === 'workouts' && c.method === 'POST') && (await state()).tpWorkouts === 1);
    const label = await menuLabel('trainingpeaks');
    if (label !== 'TrainingPeaks connecté') s.fail(`menu après rechargement : ligne TrainingPeaks = ${JSON.stringify(label)}, attendu « TrainingPeaks connecté »`);
    const mark = await menuMark();
    if (!mark.file) s.fail('le fichier /trainingpeaks/trainingpeaks-logo.svg n’est pas servi comme une image SVG');
    // Toujours le logo en couleurs : le menu est sur fond blanc, même quand l'OS est en mode sombre.
    if (!/trainingpeaks-logo\.svg/.test(mark.mask)) s.fail(`menu : le logo TrainingPeaks n’a pas son image de fond (background-image = ${JSON.stringify(mark.mask)})`);
    if (mark.width < 60 || mark.height < 14) s.fail(`menu : le logo TrainingPeaks est trop petit (${Math.round(mark.width)} × ${Math.round(mark.height)})`);
    await s.mark('après rechargement', { tpWorkouts: 1, menuTp: 'TrainingPeaks connecté' });

    // Le serveur : le mot de passe n'est parti que dans « connect », avec l'en-tête anti-CSRF, sous le nom `username`.
    const connects = server.calls.filter((c) => c.provider === 'trainingpeaks' && c.name === 'connect');
    if (connects.length !== 2) s.fail(`serveur : ${connects.length} connexion(s) TrainingPeaks reçue(s), attendu 2 (refusée, puis acceptée)`);
    for (const c of connects) {
      if (c.body.username !== 'athlete42' || 'email' in c.body) s.fail(`serveur : la connexion TrainingPeaks doit envoyer « username », reçu ${JSON.stringify(Object.keys(c.body))}`);
    }
    const leaked = server.calls.filter((c) => c.name !== 'connect' && JSON.stringify(c.body).includes(PASSWORD));
    if (leaked.length) s.fail(`serveur : le mot de passe est parti dans ${leaked.map((c) => `${c.provider}/${c.name}`).join(', ')}`);
    const noCsrf = server.calls.filter((c) => c.method === 'POST' && !c.csrf);
    if (noCsrf.length) s.fail(`serveur : ${noCsrf.length} requête(s) POST sans l'en-tête anti-CSRF (${noCsrf.map((c) => `${c.provider}/${c.name}`).join(', ')})`);
    const final = s.last;
    if (final.storageHoldsPassword) s.fail('le mot de passe est resté dans le stockage du navigateur');
  } finally {
    await page.context().close();
  }

  // Les refus 401 sont voulus : le navigateur les note en erreur de ressource.
  // WebKit note en plus ce que le `reload()` du scénario interrompt (import de module, requête en vol) et la clé de viewport
  // `interactive-widget`, qu'il ignore : du bruit du moteur, pas de l'application.
  const webkitNoise = browser.browserType().name() === 'webkit' ? /interactive-widget|Importing a module script failed|due to access control checks/ : null;
  const errors = pageErrors.filter((e) => !/Failed to load resource: the server responded with a status of 401/.test(e) && !webkitNoise?.test(e));
  const failures = [...s.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: s.list, calls: server.calls.map((c) => ({ ...c, body: Object.keys(c.body) })) }, failures };
};
