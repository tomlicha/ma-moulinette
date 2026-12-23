'use strict';
// L'ordinateur du garage, « le trajet » (docs/design/ordinateur.md), serveur de comptes et intégrations simulés : visiteur,
// compte relié, la carte d'un service qui ouvre sa fenêtre et reprend le focus, une connexion qui arrive sans déplacer le
// focus, Échap pendant que la caméra approche, toucher à côté de l'écran, une petite fenêtre, la déconnexion de Strava sans
// rouvrir l'écran, le serveur de comptes en panne et un garage sans 3D. L'écran se pose sur la dalle vue de près, ou passe en
// plein sur les téléphones. À chaque étape : rien qui défile, rien hors de l'écran, cibles de 44 px. Captures
// `.e2e/journey-<profil>-*.png`.
const fs = require('node:fs');
const path = require('node:path');
const { activeProfile, openComputer, openPage, screenshot, sleep, ROOT, Steps } = require('../lib.cjs');

module.exports = async function journey({ browser, url }) {
  const { page, errors: pageErrors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const profile = activeProfile()?.name ?? 'desktop';
  fs.mkdirSync(path.join(ROOT, '.e2e'), { recursive: true });
  const capture = (name) => screenshot(page, path.join(ROOT, '.e2e', `journey-${profile}-${name}.png`));

  const server = { user: null, broken: false, connected: { intervals: true } };
  const json = (route, status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  await page.route('**/api/auth/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (server.broken) return json(route, 500, {});
    if (name === 'me') return json(route, 200, { user: server.user, methods: { strava: true, dev: false } });
    if (name === 'logout') server.user = null;
    return json(route, 200, {});
  });
  await page.route('**/api/integrations/**', (route) => {
    const [, , , provider, name] = new URL(route.request().url()).pathname.split('/');
    if (server.silent) return json(route, 500, {});
    if (name === 'status') return json(route, 200, { configured: provider !== server.unconfigured, connected: !!server.connected[provider] && provider !== server.unconfigured });
    return json(route, 200, {});
  });
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());

  const snapshot = (label) =>
    page.evaluate((label) => {
      const panel = document.getElementById('garage-computer');
      const screen = panel.querySelector('.journey-screen');
      const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      const all = (selector) => [...panel.querySelectorAll(selector)].filter(shown);
      const name = (el) => el.dataset.service ? `${el.dataset.side}:${el.dataset.service}` : el.className || el.id || el.textContent.trim().slice(0, 30);
      const frame = screen?.getBoundingClientRect();
      const inside = (r) => !!frame && r.top >= frame.top - 1 && r.left >= frame.left - 1 && r.bottom <= frame.bottom + 1 && r.right <= frame.right + 1;
      const targets = all('button, a[href]');
      const overlaps = [];
      for (let i = 0; i < targets.length; i++) {
        const a = targets[i].getBoundingClientRect();
        for (let j = i + 1; j < targets.length; j++) {
          const b = targets[j].getBoundingClientRect();
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push(`${name(targets[i])} / ${name(targets[j])}`);
        }
      }
      const canScroll = (el) => {
        el.scrollTop = el.scrollLeft = 1e4;
        const moved = el.scrollTop > 0 || el.scrollLeft > 0;
        el.scrollTop = el.scrollLeft = 0;
        return moved;
      };
      const cards = all('[data-service]');
      const legal = all('.account-legal a').map((a) => Math.round(a.getBoundingClientRect().top));
      return {
        label,
        open: panel.hasAttribute('data-open'),
        // Posé sur la dalle vue de près, en plein (petit écran), ou au centre (sans scène 3D).
        mode: panel.hasAttribute('data-flat') ? 'plein' : panel.hasAttribute('data-placed') ? 'posé' : 'centré',
        account: panel.dataset.account ?? null,
        title: panel.querySelector('h2').textContent.trim(),
        cards: cards.map((c) => `${name(c)}:${c.dataset.state}`).join(','),
        disabled: cards.filter((c) => c.disabled).length,
        labels: cards.map((c) => c.getAttribute('aria-label')).join(' | '),
        links: all('.journey-links path.journey-link').length,
        caption: panel.querySelector('.journey-caption')?.textContent.trim() ?? '',
        // Sur un écran bas ou étroit, la roue se resserre et sa légende s'efface.
        captionAsExpected: all('.journey-caption').length === (matchMedia('(max-width: 900px), (max-height: 560px)').matches ? 0 : 1),
        rider: all('.journey-rider')[0]?.textContent.replace(/\s+/g, ' ').trim() ?? '',
        note: all('.journey-unavailable')[0]?.textContent.trim() ?? '',
        strava: all('.strava-connect').length,
        footer: all('.journey-foot button, .journey-foot span').map((e) => e.textContent.trim()).join(' | '),
        focus: document.activeElement?.dataset?.service ? `${document.activeElement.dataset.side}:${document.activeElement.dataset.service}` : (document.activeElement?.className ?? null),
        // Les deux liens légaux du visiteur, côte à côte.
        legal: legal.length === 2 ? (Math.abs(legal[0] - legal[1]) < 2 ? 'côte à côte' : 'séparés') : '',
        small: targets.filter((t) => { const r = t.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).map((t) => `${name(t)} ${Math.round(t.getBoundingClientRect().width)}x${Math.round(t.getBoundingClientRect().height)}`).join(', '),
        outside: [...targets, ...all('h2, h3, .journey-caption, .journey-note, .account-legal, .account-pitch')].filter((e) => !inside(e.getBoundingClientRect())).map(name).join(', '),
        overlaps: overlaps.join(', '),
        // Le focus peut faire défiler un cadre même caché : on essaie. Posé sur la dalle, la boîte avant réduction compte
        // dans scrollHeight sans rien faire défiler ; ailleurs, un débordement compte aussi.
        scrolls: screen ? canScroll(screen) || (!panel.hasAttribute('data-placed') && (screen.scrollHeight > screen.clientHeight + 1 || screen.scrollWidth > screen.clientWidth + 1)) : null,
      };
    }, label);

  const s = new Steps(snapshot);
  const viewport = () => page.viewportSize() ?? { width: 1280, height: 800 };
  /** Les téléphones couchés : l'écran y est en plein ; ailleurs, il se pose sur la dalle. */
  const phone = /pixel|iphone/.test(profile);
  const waitFor = async (fn, arg, ms = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await page.evaluate(fn, arg)) return true;
      await sleep(100);
    }
    return false;
  };
  const card = (side, id) => page.locator(`#garage-computer [data-side="${side}"][data-service="${id}"]`);
  const cardState = (side, id, state) => waitFor(([side, id, state]) => document.querySelector(`#garage-computer [data-side="${side}"][data-service="${id}"]`)?.dataset.state === state, [side, id, state]);
  /** Ce que tout écran du trajet doit tenir, dans tous ses états. */
  const sound = { open: true, title: 'Où vont tes données', small: '', outside: '', overlaps: '', scrolls: false };
  const EIGHT = ['from:intervals', 'from:trainingpeaks', 'from:final-surge', 'from:nolio', 'to:strava', 'to:intervals', 'to:garmin', 'to:nolio'];
  const states = (on) => EIGHT.map((c) => `${c}:${on.includes(c) ? 'on' : 'off'}`).join(',');

  try {
    // 1. Visiteur : huit cartes fermées, le bouton officiel au centre.
    await page.reload();
    await openComputer(page);
    await waitFor(() => !!document.querySelector('#garage-computer .strava-connect'));
    await sleep(400);
    await s.mark('visiteur', {
      ...sound,
      account: 'out',
      cards: EIGHT.map((c) => `${c}:locked`).join(','),
      disabled: 8,
      strava: 1,
      links: 0,
      rider: '',
      footer: 'Compatible with Strava',
      legal: 'côte à côte',
    });
    await capture('visiteur');

    // La dalle un peu réduite (taille d'un iPad) : les cibles gardent 44 px à l'écran.
    if (!activeProfile()?.touch) {
      const size = viewport();
      await page.setViewportSize({ width: 1194, height: 834 });
      await sleep(600);
      await s.mark('visiteur, dalle réduite', { ...sound, mode: 'posé', legal: 'côte à côte' });
      await page.setViewportSize(size);
      await sleep(400);
    }

    // 2. Connecté, intervals.icu relié : deux côtés allumés, trois traits.
    server.user = { id: 'u1', displayName: 'Testeur', nameConfirmed: true };
    await page.reload();
    await openComputer(page);
    await cardState('to', 'intervals', 'on');
    await cardState('from', 'trainingpeaks', 'off');
    await sleep(500);
    await s.mark('connecté', {
      ...sound,
      account: 'in',
      cards: states(['from:intervals', 'to:intervals', 'to:strava']),
      disabled: 0,
      strava: 0,
      links: 3,
      mode: phone ? 'plein' : 'posé',
      captionAsExpected: true,
      caption: (c) => c.startsWith('Ma Moulinette') && c.includes('2 services reliés'),
      rider: /Testeur/,
      footer: 'Changer de nom | Mes données | Compatible with Strava',
      labels: /Relier TrainingPeaks/,
    });
    await capture('connecte');

    // 3. Une carte ouvre la fenêtre du service ; fermée, le focus revient sur la carte.
    await card('from', 'trainingpeaks').click();
    if (!(await waitFor(() => document.querySelector('dialog[aria-labelledby="trainingpeaks-title"]')?.open, undefined, 15_000))) s.fail('carte TrainingPeaks : sa fenêtre ne s’ouvre pas');
    await page.locator('dialog[open] [data-act="close"]').click();
    await waitFor(() => !document.querySelector('dialog[open]'));
    await s.mark('fenêtre TrainingPeaks refermée', { ...sound, focus: 'from:trainingpeaks' });

    // 4. La réponse d'un service arrive pendant que sa carte a le focus : il y reste.
    await card('from', 'trainingpeaks').focus();
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('mm:trainingpeaks-changed', { detail: { connected: true } })));
    await cardState('from', 'trainingpeaks', 'on');
    await s.mark('TrainingPeaks vient d’être relié', { ...sound, focus: 'from:trainingpeaks', links: 4, caption: /3 services reliés/ });

    // 5. Changer de nom : la fenêtre du nom.
    await page.locator('#garage-computer [data-journey="name"]').click();
    if (!(await waitFor(() => document.querySelector('dialog.name-dialog')?.open))) s.fail('« Changer de nom » : la fenêtre ne s’ouvre pas');
    await page.locator('#name-later').click();
    await waitFor(() => !document.querySelector('dialog[open]'));

    // Échap aussitôt touché, pendant que la caméra approche : rien n'apparaît après coup, le garage revient.
    await page.keyboard.press('Escape');
    await page.locator('[data-spot="computer"]').click();
    await page.keyboard.press('Escape');
    await sleep(2000);
    const left = await page.evaluate(() => {
      const panel = document.getElementById('garage-computer');
      return {
        open: panel.hasAttribute('data-open'),
        arrived: panel.hasAttribute('data-arrived'),
        spots: getComputedStyle(document.getElementById('garage-spots')).visibility,
        focus: document.activeElement?.dataset?.spot ?? null,
      };
    });
    if (left.open || left.arrived || left.spots !== 'visible' || left.focus !== 'computer') s.fail(`Échap pendant l’approche : ${JSON.stringify(left)}`);

    // Toucher à côté de l'écran le ferme, et le focus revient à l'ordinateur (en plein, il n'y a pas d'à côté).
    if (!phone) {
      await openComputer(page);
      await page.mouse.click(8, viewport().height - 8);
      if (!(await waitFor(() => !document.getElementById('garage-computer').hasAttribute('data-open')))) s.fail('toucher à côté de l’écran : il reste ouvert');
      if (!(await waitFor(() => document.activeElement?.dataset?.spot === 'computer'))) s.fail('toucher à côté de l’écran : le focus ne revient pas à l’ordinateur');
    }

    // Une petite fenêtre d'ordinateur : l'écran passe en plein, les cibles restent de 44 px.
    await openComputer(page);
    if (!activeProfile()?.touch) {
      const size = viewport();
      await page.setViewportSize({ width: 900, height: 600 });
      await waitFor(() => document.getElementById('garage-computer').hasAttribute('data-flat'));
      await sleep(400);
      await s.mark('fenêtre 900 × 600', { ...sound, mode: 'plein', links: 4 });
      await page.setViewportSize(size);
      await sleep(400);
      await s.mark('fenêtre rendue', { ...sound, mode: 'posé', links: 4 });
    }

    // 6. Se déconnecter depuis la fenêtre Strava : l'écran passe à « sans compte » sans être rouvert.
    await card('to', 'strava').click();
    await waitFor(() => document.querySelector('dialog.strava-dialog')?.open, undefined, 15_000);
    await page.locator('#strava-logout').click();
    await waitFor(() => document.getElementById('garage-computer').dataset.account === 'out');
    await waitFor(() => !document.querySelector('dialog[open]'));
    await s.mark('déconnecté de Strava', { ...sound, account: 'out', disabled: 8, strava: 1, links: 0, rider: '' });

    // 7. Des services qui ne répondent pas gardent leur carte, avec « Relier » ; sans clés sur le serveur, pas de carte.
    server.silent = true;
    server.user = { id: 'u1', displayName: 'Testeur', nameConfirmed: true };
    // Sans les derniers états connus, gardés sur l'appareil.
    const forget = () => page.evaluate(() => localStorage.removeItem('mm:integration-statuses'));
    await forget();
    await page.reload();
    await openComputer(page);
    await cardState('from', 'intervals', 'off');
    await sleep(400);
    await s.mark('services sans réponse', { ...sound, account: 'in', cards: states(['to:strava']) });
    server.silent = false;
    server.unconfigured = 'nolio';
    await forget();
    await page.reload();
    await openComputer(page);
    await cardState('to', 'intervals', 'on');
    await sleep(400);
    await s.mark('Nolio sans clés', {
      ...sound,
      cards: states(['from:intervals', 'to:intervals', 'to:strava']).split(',').filter((c) => !c.includes('nolio')).join(','),
    });

    // 8. Serveur de comptes en panne : on le dit, aucune carte.
    server.broken = true;
    await page.reload();
    await openComputer(page);
    await sleep(800);
    await s.mark('comptes indisponibles', { ...sound, account: 'unavailable', cards: '', note: 'Comptes indisponibles pour l’instant', strava: 0 });
  } finally {
    await page.context().close();
  }

  // 9. La scène 3D introuvable : l'ordinateur s'ouvre quand même, au centre, avec ses cartes.
  const flat = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  try {
    await flat.page.route('**/render/garage/garage-view*', (r) => r.abort());
    await flat.page.reload();
    await openComputer(flat.page);
    const bare = await flat.page.evaluate(() => ({
      garage: document.querySelector('.home').dataset.garage,
      cards: [...document.querySelectorAll('#garage-computer [data-service]')].filter((c) => c.getClientRects().length).length,
    }));
    if (bare.garage !== 'failed' || bare.cards !== 8) s.fail(`sans 3D : ${JSON.stringify(bare)}`);
  } finally {
    await flat.page.context().close();
  }

  // 10. La scène 3D qui échoue une fois construite : rien ne doit continuer à viser sa caméra.
  const dead = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  try {
    await dead.page.route('**/render/garage/garage-view.ts*', async (route) => {
      const response = await route.fetch();
      // La vue se construit, sans « rendu lent » (la caméra glisse), puis sa préparation échoue.
      const broken = `\nconst create = GarageView.create;\nGarageView.create = async (...args) => {\n  const view = await create.apply(GarageView, args);\n  view.slow = false;\n  view.prepare = async () => { throw new Error('échec simulé'); };\n  return view;\n};\n`;
      await route.fulfill({ response, body: (await response.text()) + broken });
    });
    await dead.page.reload();
    await dead.page.waitForSelector('.home[data-garage="failed"]', { timeout: 60_000 });
    await openComputer(dead.page).catch(() => s.fail('3D en échec après sa construction : l’écran de l’ordinateur n’apparaît pas'));
  } finally {
    await dead.page.context().close();
  }

  // Les refus 500 simulés (serveur en panne) sont voulus : le navigateur les note en erreur de ressource.
  const errors = pageErrors.filter((e) => !/Failed to load resource/.test(e));
  const failures = [...s.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: s.list }, failures };
};
