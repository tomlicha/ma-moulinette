'use strict';
// Garmin Connect : la ligne du menu du compte (cachée si le serveur n'a pas les clés), la fenêtre de connexion (chargée à la
// première ouverture, connexion dans une fenêtre qui se referme seule), puis « Envoyer à Garmin » depuis l'éditeur : réserves
// montrées avant l'envoi, date au calendrier, refus de Garmin dits en clair, compte non relié qui mène à la connexion, déconnexion.
// Le serveur et Garmin sont simulés à la main : la fidélité au vrai Worker est celle des tests de src/server/garmin.test.ts.
// Sur téléphone, le bouton est dans le menu « ⋯ » de l'éditeur : le scénario le touche comme le fait le cycliste.
const { openComputer, openPage, sleep, Steps, activeProfile } = require('../lib.cjs');

module.exports = async function garmin({ browser, url }) {
  const { page, errors: pageErrors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);

  // Le serveur simulé : l'état du compte Garmin et la liste de tout ce que la page lui a demandé.
  const server = { configured: false, connected: false, canSend: true, sendError: undefined, calls: [], sent: [], disconnects: 0 };
  const json = (route, status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  await page.route('**/api/auth/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (name === 'me') return json(route, 200, { user: { id: 'u1', displayName: 'Testeur', nameConfirmed: true }, methods: { strava: true, dev: true } });
    return json(route, 200, {});
  });
  // Sur la page (elle passe avant le filet `**/api/**` d'openPage) et sur le contexte (la fenêtre de connexion est une autre page).
  const garminRoute = (route) => {
    const req = route.request();
    const name = new URL(req.url()).pathname.split('/').pop();
    const body = req.method() === 'POST' ? JSON.parse(req.postData() || '{}') : {};
    server.calls.push({ name, method: req.method(), csrf: !!req.headers()['x-mamoulinette'], body });
    if (name === 'status') return json(route, 200, { configured: server.configured, connected: server.connected, canSend: server.connected && server.canSend });
    if (name === 'login') {
      // Garmin, côté serveur : le cycliste a dit oui, la page prévient la fenêtre qui l'a ouverte et se ferme.
      server.connected = true;
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><p>Garmin Connect est connecté.</p><script>window.opener&&window.opener.postMessage("garmin-connected",location.origin);window.close()</script>' });
    }
    if (name === 'disconnect') {
      server.connected = false;
      server.disconnects++;
      return json(route, 200, { connected: false, notified: true });
    }
    if (name === 'send') {
      if (server.sendError) return json(route, server.sendError === 'garmin_permission' ? 412 : 502, { error: server.sendError });
      server.sent.push(body);
      return json(route, 200, { sent: true, workoutId: 4242, ...(body.date ? { date: body.date } : {}), notes: [] });
    }
    return json(route, 404, {});
  };
  await page.route('**/api/garmin/**', garminRoute);
  await page.context().route('**/api/garmin/**', garminRoute);
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());
  // Toucher « à la Safari » : un bouton touché ne prend pas le focus (voir integrations.cjs). Chromium de bureau seulement.
  if (browser.browserType().name() === 'chromium' && activeProfile()?.name !== 'pixel9') await page.addInitScript(() => {
    document.addEventListener('mousedown', (e) => {
      if (!(e.target instanceof Element) || !e.target.closest('button')) return;
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }, true);
  });
  const loaded = [];
  page.on('request', (r) => /garmin-dialog/.test(r.url()) && loaded.push(r.url().split('/').pop()?.split('?')[0]));
  await page.reload();
  await openComputer(page); await page.locator('.account-chip:visible').first().waitFor();

  const snapshot = (label) =>
    page.evaluate(([label, loaded]) => {
      const rect = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, bottom: r.bottom }; };
      const inView = (el) => { const r = rect(el); return r.top >= -1 && r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; };
      const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      const dialogOf = (id) => document.querySelector(`dialog[aria-labelledby="${id}"]`);
      const account = dialogOf('garmin-title');
      const send = dialogOf('garmin-send-title');
      const menuRow = [...document.querySelectorAll('.account-menu [data-act="garmin"]')];
      return {
        label,
        loadedChunks: loaded,
        accountDialogs: document.querySelectorAll('dialog[aria-labelledby="garmin-title"]').length,
        account: account && {
          open: account.open,
          inView: account.open && inView(account.querySelector('form')),
          title: account.querySelector('h2')?.textContent ?? '',
          outVisible: visible(account.querySelector('.garmin-out')),
          inVisible: visible(account.querySelector('.garmin-in')),
          connectDisabled: account.querySelector('[data-act="connect"]')?.disabled,
          status: account.querySelector('.fs-status')?.textContent.trim() ?? '',
          tileLoaded: [...account.querySelectorAll('.garmin-tile')].every((i) => i.complete && i.naturalWidth > 0),
        },
        send: send && {
          open: send.open,
          inView: send.open && inView(send.querySelector('form')),
          name: send.querySelector('.garmin-send-name')?.textContent ?? '',
          formVisible: visible(send.querySelector('.garmin-send-form')),
          connectVisible: visible(send.querySelector('.garmin-send-connect')),
          why: send.querySelector('.garmin-connect-why')?.textContent.trim() ?? '',
          notes: [...send.querySelectorAll('.garmin-notes li')].map((li) => li.textContent),
          date: send.querySelector('input[name="date"]')?.value ?? '',
          dateDisabled: send.querySelector('input[name="date"]')?.disabled,
          sendVisible: visible(send.querySelector('[data-act="send"]')),
          sendDisabled: send.querySelector('[data-act="send"]')?.disabled,
          status: send.querySelector('.fs-status')?.textContent.trim() ?? '',
          closeLabel: send.querySelector('[data-act="close"]')?.textContent.trim() ?? '',
        },
        // Une ligne par écran : toutes disent la même chose ; « cachée » quand le serveur n'a pas les clés.
        menuText: [...new Set(menuRow.map((b) => b.textContent.replace(/\s+/g, ' ').trim()))].join(' | '),
        menuHidden: menuRow.every((b) => b.hidden),
        today: (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })(),
        storageHoldsToken: (JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })).toLowerCase().includes('access'),
      };
    }, [label, loaded]);

  const s = new Steps(snapshot);
  const waitFor = async (fn, ms = 6000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await fn()) return true;
      await sleep(100);
    }
    return false;
  };
  const state = () => snapshot('attente');
  /** La fenêtre Garmin a fini de se charger : elle montre « connecter » ou « connecté », plus rien de vide. */
  const accountReady = async () => { const d = (await state()).account; return !!d?.open && (d.inVisible || d.outVisible); };
  const openMenu = async () => {
    await openComputer(page); await page.locator('.account-chip:visible').first().click();
    await sleep(250);
  };
  const closeDialog = async (selector = 'dialog[open]') => {
    await page.locator(`${selector} [data-act="close"]`).click();
    await waitFor(async () => !(await page.locator('dialog[open]').count()));
  };
  const phone = () => page.evaluate(() => matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 460px)').matches);
  /** Touche « Envoyer à Garmin » comme le cycliste : sur téléphone, après avoir ouvert le menu « ⋯ » de l'éditeur. */
  const touchSend = async () => {
    if (await phone()) {
      await page.locator('#ed-more').click();
      await sleep(250);
    }
    await page.locator('#ed-garmin').click();
  };

  try {
    // 1. Le serveur n'a pas les clés : la ligne n'apparaît pas dans le menu.
    await openMenu();
    await waitFor(async () => server.calls.some((c) => c.name === 'status'));
    await sleep(300);
    await s.mark('serveur sans clés Garmin', { menuHidden: true, accountDialogs: 0, loadedChunks: (c) => c.length === 0 });
    await page.keyboard.press('Escape');

    // 2. Avec les clés : la ligne arrive, le code de la fenêtre n'est pas encore chargé.
    server.configured = true;
    await page.reload();
    await openComputer(page); await page.locator('.account-chip:visible').first().waitFor();
    await openMenu();
    await waitFor(async () => !(await state()).menuHidden);
    await s.mark('serveur avec clés Garmin', { menuHidden: false, menuText: 'Connecter Garmin Connect', accountDialogs: 0, loadedChunks: (c) => c.length === 0 });

    // 3. Première ouverture : la fenêtre se charge, le bouton de connexion est proposé.
    await page.locator('.account-menu:visible [data-act="garmin"]').click();
    await waitFor(accountReady);
    await s.mark('fenêtre Garmin, première ouverture', {
      account: (d) => d?.open && d.inView && d.title === 'Garmin Connect™' && d.outVisible && !d.inVisible && d.connectDisabled === false && d.tileLoaded,
      accountDialogs: 1,
      loadedChunks: (c) => c.some((x) => /garmin-dialog/.test(x)),
    });

    // 4. Connexion dans une fenêtre qui se referme seule : la fenêtre et le menu suivent sans rechargement.
    const popup = page.waitForEvent('popup', { timeout: 8000 }).catch(() => undefined);
    await page.locator('dialog[open] [data-act="connect"]').click();
    const opened = await popup;
    if (!opened) s.fail('la connexion n’a pas ouvert de fenêtre Garmin');
    await waitFor(async () => (await state()).account?.inVisible);
    await s.mark('connecté à Garmin', {
      account: (d) => d?.inVisible && !d.outVisible,
      menuText: 'Garmin Connect connecté',
    });

    // 5. Même fenêtre à la réouverture, jamais une seconde.
    await closeDialog();
    await openMenu();
    await page.locator('.account-menu:visible [data-act="garmin"]').click();
    await waitFor(accountReady);
    await s.mark('fenêtre Garmin rouverte', { account: (d) => d?.open && d.inVisible, accountDialogs: 1 });
    await closeDialog();

    // 6. L'éditeur : « Envoyer à Garmin » montre les réserves, propose le jour d'aujourd'hui, puis envoie.
    await page.evaluate(() => (location.hash = '#seances'));
    await waitFor(async () => (await page.locator('dialog[aria-labelledby="garmin-send-title"]').count()) === 1, 15000);
    await sleep(600);
    await touchSend();
    await waitFor(async () => (await state()).send?.open && !(await state()).send.sendDisabled);
    const before = await state();
    await s.mark('envoi : fenêtre ouverte', {
      send: (d) => d?.open && d.inView && d.formVisible && !d.connectVisible && d.sendVisible && !d.sendDisabled && d.name.length > 0
        && d.date === before.today && d.dateDisabled === false && d.closeLabel === 'Annuler',
    });
    const sendName = before.send.name;
    await page.locator('dialog[open] [data-act="send"]').click();
    await waitFor(async () => /^Envoyée/.test((await state()).send?.status ?? ''));
    await s.mark('séance envoyée au calendrier', {
      send: (d) => /^Envoyée pour le \d{4}-\d{2}-\d{2}/.test(d?.status ?? '') && !d.formVisible && !d.sendVisible && d.closeLabel === 'Fermer',
    });
    const first = server.sent[0];
    if (!first) s.fail('serveur : aucune séance reçue');
    else {
      if (first.date !== before.today) s.fail(`serveur : date reçue ${first.date}, attendu ${before.today}`);
      if (first.workout?.name !== sendName) s.fail(`serveur : séance reçue « ${first.workout?.name} », attendu « ${sendName} »`);
      if (!(first.ftpW > 0)) s.fail(`serveur : FTP reçue ${first.ftpW}, attendu un nombre positif`);
      if (!Array.isArray(first.workout?.steps) || !first.workout.steps.length) s.fail('serveur : la séance reçue n’a pas d’étapes');
      if (first.workout?.messages?.length) s.fail('serveur : les messages de séance ne devraient pas voyager');
    }
    await closeDialog();

    // 7. Sans date : la séance rejoint seulement la liste Garmin.
    await touchSend();
    await waitFor(async () => (await state()).send?.open && !(await state()).send.sendDisabled);
    await page.locator('dialog[open] input[name="plan"]').uncheck();
    await s.mark('envoi sans calendrier', { send: (d) => d?.open && d.dateDisabled === true });
    await page.locator('dialog[open] [data-act="send"]').click();
    await waitFor(async () => server.sent.length === 2);
    await waitFor(async () => /^Envoyée/.test((await state()).send?.status ?? ''));
    await s.mark('envoyée sans date', { send: (d) => /^Envoyée dans tes séances/.test(d?.status ?? '') });
    if (server.sent[1] && 'date' in server.sent[1]) s.fail(`serveur : une date est partie alors que le calendrier était décoché (${server.sent[1].date})`);
    await closeDialog();

    // 8. Garmin refuse (permission) : le message est en clair et on peut réessayer.
    server.sendError = 'garmin_permission';
    await touchSend();
    await waitFor(async () => (await state()).send?.open && !(await state()).send.sendDisabled);
    await page.locator('dialog[open] [data-act="send"]').click();
    await waitFor(async () => /autorisé/.test((await state()).send?.status ?? ''));
    await s.mark('refus de Garmin', { send: (d) => /Tu n’as pas autorisé l’import de séances/.test(d?.status ?? '') && d.formVisible && d.sendDisabled === false });
    server.sendError = undefined;
    await closeDialog();

    // 9. Compte non relié : la fenêtre mène à la connexion plutôt que d'échouer.
    server.connected = false;
    await touchSend();
    await waitFor(async () => (await state()).send?.connectVisible);
    await s.mark('envoi sans compte Garmin', { send: (d) => d?.open && d.inView && d.connectVisible && !d.formVisible && !d.sendVisible && /Relie d’abord/.test(d.why) });
    await page.locator('dialog[open] .garmin-send-connect [data-act="connect"]').click();
    await waitFor(async () => (await accountReady()) && !(await state()).send?.open);
    await s.mark('menée à la connexion Garmin', { account: (d) => d?.open && d.outVisible && !d.inVisible, send: (d) => d?.open === false });
    await closeDialog();

    // 10. Déconnexion depuis la fenêtre : le serveur est prévenu, le menu suit.
    server.connected = true;
    await openMenu();
    await page.locator('.account-menu:visible [data-act="garmin"]').click();
    await waitFor(async () => (await accountReady()) && (await state()).account.inVisible);
    await page.locator('dialog[open] [data-act="disconnect"]').click();
    await waitFor(async () => (await state()).account?.outVisible);
    await s.mark('déconnecté de Garmin', { account: (d) => d?.outVisible && !d.inVisible && /déconnecté/.test(d.status), menuText: 'Connecter Garmin Connect' });
    if (server.disconnects !== 1) s.fail(`serveur : ${server.disconnects} déconnexion(s) reçue(s), attendu 1`);
    await closeDialog();

    // Le serveur : tout POST porte l'en-tête anti-CSRF, et aucun jeton ne traîne dans le stockage du navigateur.
    const noCsrf = server.calls.filter((c) => c.method === 'POST' && !c.csrf);
    if (noCsrf.length) s.fail(`serveur : ${noCsrf.length} requête(s) POST sans l'en-tête anti-CSRF (${noCsrf.map((c) => c.name).join(', ')})`);
    if (s.last.storageHoldsToken) s.fail('un jeton Garmin est resté dans le stockage du navigateur');
  } finally {
    await page.context().close();
  }

  // Le refus 412 et la panne 502 simulés sont voulus : le navigateur les note en erreur de ressource.
  const errors = pageErrors.filter((e) => !/Failed to load resource: the server responded with a status of (412|502)/.test(e));
  const failures = [...s.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: s.list, calls: server.calls.map((c) => ({ ...c, body: Object.keys(c.body) })) }, failures };
};
