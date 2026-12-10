'use strict';
// Nolio : la ligne du menu du compte et les boutons d'envoi (cachés tant que le serveur n'a pas l'application Nolio), la fenêtre
// de connexion (chargée à la première ouverture ; l'autorisation s'ouvre à part, refusée puis acceptée, et prévient la fenêtre),
// l'import des séances dans la bibliothèque, « Envoyer à Nolio » depuis l'éditeur (jour proposé, refus dit en clair, compte non
// relié qui mène à la connexion), le bouton d'envoi de la sortie qui suit le compte, la déconnexion qui retire les séances
// importées. Le serveur est simulé à la main : sa fidélité au vrai Worker est celle de src/server/nolio.test.ts. Sur téléphone,
// le bouton de l'éditeur est dans le menu « ⋯ ».
const { openComputer, openPage, sleep, Steps, activeProfile } = require('../lib.cjs');

const TODAY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();

module.exports = async function nolio({ browser, url }) {
  const { page, errors: pageErrors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);

  const server = { configured: false, connected: false, authorize: false, logins: 0, sendError: undefined, calls: [], sent: [], disconnects: 0 };
  // La fenêtre d'autorisation est une page à part : la route est posée sur le contexte. Elle tient lieu de Nolio et du retour du Worker.
  // Comme avec le vrai Nolio (Cross-Origin-Opener-Policy), elle n'a plus de lien avec l'application : elle passe par le canal.
  await page.context().route('**/api/integrations/nolio/login', (route) => {
    server.logins++;
    server.connected = server.authorize;
    const message = server.authorize ? 'nolio-connected' : 'nolio-failed';
    return route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><script>window.opener=null;const c=new BroadcastChannel('mm-oauth');c.onmessage=(e)=>{if(e.data==='${message}:ack')window.close()};c.postMessage('${message}')</script>` });
  });
  const json = (route, status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  await page.route('**/api/auth/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (name === 'me') return json(route, 200, { user: { id: 'u1', displayName: 'Testeur', nameConfirmed: true }, methods: { strava: true, dev: true } });
    return json(route, 200, {});
  });
  await page.route('**/api/integrations/nolio/**', (route) => {
    const req = route.request();
    const name = new URL(req.url()).pathname.split('/').pop();
    const body = req.method() === 'POST' ? JSON.parse(req.postData() || '{}') : {};
    server.calls.push({ name, method: req.method(), csrf: !!req.headers()['x-mamoulinette'], body });
    if (name === 'status') return json(route, 200, { configured: server.configured, connected: server.connected });
    if (name === 'disconnect') { server.connected = false; server.disconnects++; return json(route, 200, { connected: false, notified: true }); }
    if (name === 'workouts') {
      return json(route, 200, {
        workouts: [{
          workout: { name: 'Seuil 3x10', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.95, to: 0.95 } }], messages: [], warnings: [] },
          source: { provider: 'nolio', workoutKey: '11', scheduledAt: TODAY },
        }],
        errors: [],
      });
    }
    if (name === 'send') {
      if (server.sendError) return json(route, 422, { error: server.sendError });
      server.sent.push(body);
      return json(route, 200, { sent: true, eventId: '9001', date: body.date, notes: [] });
    }
    return json(route, 404, {});
  });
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
  page.on('request', (r) => /nolio-dialog/.test(r.url()) && loaded.push(r.url().split('/').pop()?.split('?')[0]));
  await page.reload();
  await openComputer(page); await page.locator('.account-chip:visible').first().waitFor();

  const snapshot = (label) =>
    page.evaluate(([label, loaded]) => {
      const rect = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, bottom: r.bottom }; };
      const inView = (el) => { const r = rect(el); return r.top >= -1 && r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; };
      const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      const dialogOf = (id) => document.querySelector(`dialog[aria-labelledby="${id}"]`);
      const account = dialogOf('nolio-title');
      const send = dialogOf('nolio-send-title');
      const menuRow = [...document.querySelectorAll('.account-menu [data-act="nolio"]')];
      const exportBtn = document.getElementById('export-nolio');
      let library = [];
      try { library = JSON.parse(localStorage.getItem('mamoulinette.workouts') || '[]'); } catch { /* bibliothèque illisible : zéro */ }
      return {
        label,
        loadedChunks: loaded,
        accountDialogs: document.querySelectorAll('dialog[aria-labelledby="nolio-title"]').length,
        account: account && {
          open: account.open,
          inView: account.open && inView(account.querySelector('form')),
          credentialsVisible: visible(account.querySelector('.fs-credentials')),
          connectedVisible: visible(account.querySelector('.fs-connected')),
          connectLabel: account.querySelector('.fs-credentials [data-act="connect"]')?.textContent.trim() ?? '',
          secretFields: account.querySelectorAll('input:not([type="checkbox"])').length,
          status: account.querySelector('.fs-status')?.textContent.trim() ?? '',
          fits: account.open && [account, account.querySelector('form')].every((el) => el.scrollHeight <= el.clientHeight + 1),
          // La case du mode ERG : à gauche de son texte, à hauteur de sa première ligne.
          ergAligned: (() => {
            const box = account.querySelector('.fs-erg-choice input');
            if (!visible(box)) return null;
            const text = document.createRange();
            text.selectNodeContents(box.nextSibling);
            const line = text.getClientRects()[0];
            const b = box.getBoundingClientRect();
            return b.right <= line.left && Math.abs((b.top + b.bottom) / 2 - (line.top + line.bottom) / 2) <= 4;
          })(),
          logo: (() => { const l = account.querySelector('.nolio-logo'); const r = l?.getBoundingClientRect(); return r ? `${Math.round(r.width)}x${Math.round(r.height)}` : ''; })(),
        },
        send: send && {
          open: send.open,
          inView: send.open && inView(send.querySelector('form')),
          name: send.querySelector('.nolio-send-name')?.textContent ?? '',
          formVisible: visible(send.querySelector('.nolio-send-form')),
          connectVisible: visible(send.querySelector('.nolio-send-connect')),
          why: send.querySelector('.nolio-connect-why')?.textContent.trim() ?? '',
          date: send.querySelector('input[name="date"]')?.value ?? '',
          sendVisible: visible(send.querySelector('[data-act="send"]')),
          sendDisabled: send.querySelector('[data-act="send"]')?.disabled,
          status: send.querySelector('.fs-status')?.textContent.trim() ?? '',
          closeLabel: send.querySelector('[data-act="close"]')?.textContent.trim() ?? '',
        },
        menuText: [...new Set(menuRow.map((b) => b.textContent.replace(/\s+/g, ' ').trim()))].join(' | '),
        menuHidden: menuRow.every((b) => b.hidden),
        exportHidden: exportBtn?.hidden ?? null,
        editorHidden: document.getElementById('ed-nolio')?.hidden ?? null,
        exportText: exportBtn?.textContent.trim() ?? '',
        nolioWorkouts: library.filter((w) => w.source?.provider === 'nolio').length,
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
  const openMenu = async () => { await openComputer(page); await page.locator('.account-chip:visible').first().click(); await sleep(250); };
  /** Touche la ligne du menu ; si le menu s'est refermé entre-temps (le compte se redessine à chaque changement), il est rouvert d'abord. */
  const touchMenuRow = async (act) => {
    const row = page.locator(`.account-menu:visible [data-act="${act}"]`);
    if (!(await row.count())) await openMenu();
    try { await row.click({ timeout: 4000 }); } catch (e) {
      const info = await page.evaluate(() => [...document.querySelectorAll('.account')].map((a) => ({ cls: a.className, hidden: a.hidden, menuHidden: a.querySelector('.account-menu')?.hidden, rows: [...a.querySelectorAll('[data-act]')].map((b) => b.dataset.act + (b.hidden ? '(h)' : '')).join(','), disp: a.querySelector('.account-menu') && getComputedStyle(a.querySelector('.account-menu')).display })));
      throw new Error('ligne du menu introuvable : ' + JSON.stringify(info));
    }
  };
  const closeDialog = async () => {
    await page.locator('dialog[open] [data-act="close"]').click();
    await waitFor(async () => !(await page.locator('dialog[open]').count()));
  };
  const phone = () => page.evaluate(() => matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 460px)').matches);
  const touchSend = async () => {
    if (await phone()) { await page.locator('#ed-more').click(); await sleep(250); }
    await page.locator('#ed-nolio').click();
  };

  try {
    // 1. Le serveur n'a pas la clé de chiffrement : ni ligne dans le menu, ni bouton d'envoi de la sortie.
    await openMenu();
    await waitFor(async () => server.calls.some((c) => c.name === 'status'));
    await sleep(300);
    await s.mark('serveur sans clé Nolio', { menuHidden: true, exportHidden: true, editorHidden: true, accountDialogs: 0, loadedChunks: (c) => c.length === 0 });
    await page.keyboard.press('Escape');

    // 2. Avec la clé : la ligne arrive, le code de la fenêtre n'est pas encore chargé.
    server.configured = true;
    await page.reload();
    await openComputer(page); await page.locator('.account-chip:visible').first().waitFor();
    await openMenu();
    await waitFor(async () => !(await state()).menuHidden);
    await s.mark('serveur avec clé Nolio', { menuHidden: false, menuText: 'Connecter Nolio', accountDialogs: 0, loadedChunks: (c) => c.length === 0 });

    // 3. Première ouverture : la fenêtre se charge, un seul bouton, aucun identifiant à saisir.
    await touchMenuRow('nolio');
    await waitFor(async () => (await state()).account?.open && (await state()).account.credentialsVisible);
    await s.mark('fenêtre Nolio, première ouverture', {
      account: (d) => d?.open && d.inView && d.fits && d.credentialsVisible && !d.connectedVisible && d.connectLabel === 'Connecter Nolio' && d.secretFields === 0 && /^\d+x\d+$/.test(d.logo) && d.logo !== '0x0',
      accountDialogs: 1,
      loadedChunks: (c) => c.some((x) => /nolio-dialog/.test(x)),
    });

    // 4. Autorisation refusée : le message est en clair, le bouton reste, rien n'est importé.
    await page.locator('dialog[open] [data-act="connect"]').click();
    await waitFor(async () => /n’a pas abouti/.test((await state()).account?.status ?? ''));
    await sleep(900);
    await s.mark('autorisation refusée', { account: (d) => d?.credentialsVisible && !d.connectedVisible && /n’a pas abouti/.test(d.status), nolioWorkouts: 0 });

    // 5. Autorisation donnée : connecté, séance rangée dans la bibliothèque, menu et bouton d'envoi de sortie à jour.
    server.authorize = true;
    await page.locator('dialog[open] [data-act="connect"]').click();
    await waitFor(async () => /créée/.test((await state()).account?.status ?? ''));
    await s.mark('connecté et importé', {
      account: (d) => d?.connectedVisible && !d.credentialsVisible && /1 créée\(s\)/.test(d.status) && d.ergAligned === true && d.fits,
      nolioWorkouts: 1,
      menuText: 'Nolio connecté',
    });
    if (server.logins !== 2) s.fail(`serveur : ${server.logins} départ(s) vers Nolio, attendu 2`);
    await waitFor(async () => (await state()).exportHidden === false);
    await s.mark('bouton d’envoi de la sortie', { exportHidden: false, exportText: 'Envoyer à Nolio' });

    // 6. Resynchroniser : aucun doublon.
    await page.locator('dialog[open] [data-act="sync"]').click();
    await waitFor(async () => /1 inchangée\(s\)/.test((await state()).account?.status ?? ''));
    await s.mark('deuxième synchronisation', { account: (d) => /0 créée\(s\), 0 mise\(s\) à jour, 1 inchangée\(s\)/.test(d?.status ?? ''), nolioWorkouts: 1 });
    await closeDialog();

    // 7. L'éditeur : « Envoyer à Nolio » propose aujourd'hui, puis envoie.
    await page.evaluate(() => (location.hash = '#seances'));
    await waitFor(async () => (await page.locator('dialog[aria-labelledby="nolio-send-title"]').count()) === 1, 15000);
    await sleep(600);
    await waitFor(async () => (await state()).editorHidden === false);
    await s.mark('bouton de l’éditeur montré', { editorHidden: false });
    await touchSend();
    await waitFor(async () => (await state()).send?.open && !(await state()).send.sendDisabled);
    const before = await state();
    await s.mark('envoi : fenêtre ouverte', {
      send: (d) => d?.open && d.inView && d.formVisible && !d.connectVisible && d.sendVisible && !d.sendDisabled && d.name.length > 0 && d.date === TODAY && d.closeLabel === 'Annuler',
    });
    await page.locator('dialog[open] [data-act="send"]').click();
    await waitFor(async () => /^Envoyée/.test((await state()).send?.status ?? ''));
    await s.mark('séance envoyée au calendrier', { send: (d) => /^Envoyée pour le \d{4}-\d{2}-\d{2}/.test(d?.status ?? '') && !d.formVisible && !d.sendVisible && d.closeLabel === 'Fermer' });
    const first = server.sent[0];
    if (!first) s.fail('serveur : aucune séance reçue');
    else {
      if (first.date !== TODAY) s.fail(`serveur : date reçue ${first.date}, attendu ${TODAY}`);
      if (first.workout?.name !== before.send.name) s.fail(`serveur : séance reçue « ${first.workout?.name} », attendu « ${before.send.name} »`);
      if (!Array.isArray(first.workout?.steps) || !first.workout.steps.length) s.fail('serveur : la séance reçue n’a pas d’étapes');
      if (first.workout?.messages?.length) s.fail('serveur : les messages de séance ne devraient pas voyager');
    }
    await closeDialog();

    // 8. Nolio refuse : le message est en clair et on peut réessayer.
    server.sendError = 'nolio_rejected';
    await touchSend();
    await waitFor(async () => (await state()).send?.open && !(await state()).send.sendDisabled);
    await page.locator('dialog[open] [data-act="send"]').click();
    await waitFor(async () => /refusé/.test((await state()).send?.status ?? ''));
    await s.mark('refus de Nolio', { send: (d) => /Nolio a refusé cette demande/.test(d?.status ?? '') && d.formVisible && d.sendDisabled === false });
    server.sendError = undefined;
    await closeDialog();

    // 9. Compte non relié : la fenêtre mène à la connexion plutôt que d'échouer.
    server.connected = false;
    await touchSend();
    await waitFor(async () => (await state()).send?.connectVisible);
    await s.mark('envoi sans compte Nolio', { send: (d) => d?.open && d.inView && d.connectVisible && !d.formVisible && !d.sendVisible && /Relie d’abord/.test(d.why) });
    await page.locator('dialog[open] .nolio-send-connect [data-act="connect"]').click();
    await waitFor(async () => (await state()).account?.open && (await state()).account.credentialsVisible && !(await state()).send?.open);
    await s.mark('menée à la connexion Nolio', { account: (d) => d?.open && d.credentialsVisible, send: (d) => d?.open === false });

    // 10. Déconnexion depuis la fenêtre : le serveur est prévenu, le menu suit, le bouton d'envoi de sortie propose de se connecter.
    server.connected = true;
    await closeDialog();
    await openMenu();
    await touchMenuRow('nolio');
    await waitFor(async () => (await state()).account?.connectedVisible);
    await page.locator('dialog[open] [data-act="disconnect"]').click();
    await waitFor(async () => (await state()).account?.credentialsVisible);
    await waitFor(async () => (await state()).exportText === 'Connecter Nolio');
    await s.mark('déconnecté de Nolio', { account: (d) => d?.credentialsVisible && /déconnecté.*retirée/.test(d.status), nolioWorkouts: 0, menuText: 'Connecter Nolio', exportHidden: false, exportText: 'Connecter Nolio' });
    if (server.disconnects !== 1) s.fail(`serveur : ${server.disconnects} déconnexion(s) reçue(s), attendu 1`);
    await closeDialog();

    // Le serveur : tout POST porte l'en-tête anti-CSRF.
    const noCsrf = server.calls.filter((c) => c.method === 'POST' && !c.csrf);
    if (noCsrf.length) s.fail(`serveur : ${noCsrf.length} requête(s) POST sans l'en-tête anti-CSRF (${noCsrf.map((c) => c.name).join(', ')})`);
  } finally {
    await page.context().close();
  }

  // Les refus 401 et 422 simulés sont voulus : le navigateur les note en erreur de ressource.
  const errors = pageErrors.filter((e) => !/Failed to load resource: the server responded with a status of (401|422)/.test(e));
  const failures = [...s.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: s.list, calls: server.calls.map((c) => ({ ...c, body: Object.keys(c.body) })) }, failures };
};
