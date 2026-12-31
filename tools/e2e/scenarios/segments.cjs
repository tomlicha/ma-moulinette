'use strict';
// Les segments chronométrés (docs/design/segments.md) au vélodrome, trainer simulé qui compte, compte connecté, serveur
// simulé avec des records : l'annonce 250 m avant la ligne et ses détenteurs, « C'est parti ! », le chrono, l'écart avec eux
// et la place en direct (5 lignes, 3 sur téléphone), puis le temps et le rang du premier tour sous le chrono du suivant, le
// temps envoyé au serveur ; le bandeau dans l'écran — sur le côté droit, jamais au milieu —, rien sous 12 px ; les repères
// sur la carte (ordinateur, tablette) ; aucune erreur de page. Au carrefour (simulé : le vélodrome n'en a pas), le chrono
// reste à l'écran. Suit l'horloge réelle (deux tours).
// Avant de rouler, le Hall of fame depuis l'accueil (porteurs, un segment choisi, dix lignes au plus, rien qui dépasse, la
// croix ; le départ le ferme) ; à la fin, un visiteur est invité à se connecter.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, waitForRender, Steps } = require('../lib.cjs');

const RIDE_STOP = 'Arrêter la sortie';
const START_MS = 90_000;
// Sans GPU, sous WebKit, la construction de la vue 3D a pris jusqu'à 351 s en CI (levelup.cjs).
const BUILD_MS = 600_000;
/** L'annonce vient après 250 m, un tour fait 503 m : large marge sur un runner lent. */
const LAP_MS = 240_000;
/** Le serveur simulé : un tour simulé dure environ une minute, entre ces temps. */
const record = (userId, name, seconds) => ({ userId, name, durationMs: seconds * 1000, atMs: 1, splitsMs: Array.from({ length: 51 }, (_, i) => Math.round(((i + 1) * seconds * 1000) / 51)) });
const BOARD = {
  segmentId: 'tour-velodrome',
  day: [record('m', 'Marie C', 55), record('a', 'Ana', 62), record('b', 'Bob', 70), record('c', 'Cléo', 80), record('d', 'Dan', 95)],
  all: [record('p', 'Paul D', 48)],
};

module.exports = async function segments({ browser, url }) {
  const profile = activeProfile()?.name ?? 'desktop';
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const efforts = [];
  const user = { id: 'u1', displayName: 'Tom', nameConfirmed: true };
  await page.route(
    (u) => u.pathname.startsWith('/api/'),
    (route) => {
      const at = new URL(route.request().url()).pathname;
      const body = () => JSON.parse(route.request().postData() || '{}');
      const json = (data) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
      if (at === '/api/auth/me') return json({ user, methods: { strava: true, dev: false } });
      if (at === '/api/sync') return json({ rev: 0, more: false, items: [], rejected: [] });
      if (at === '/api/rides') return json({ rev: body().since, more: false, rides: [], rejected: [] });
      // Le maillot vert est détenu : au vestiaire, à enfiler ou non.
      if (at === '/api/segments') return json({ me: 'u1', boards: [BOARD], jersey: 'green' });
      if (at === '/api/segments/efforts') {
        const sent = body().efforts;
        efforts.push(...sent);
        return json({ accepted: sent.map((e) => ({ id: e.id, dayRank: 2, allRank: 3 })), rejected: [] });
      }
      return json({});
    },
  );
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());
  await page.addInitScript(() => {
    window.__moulinetteSimulatedCounts = true;
  });
  await page.evaluate(() => localStorage.setItem('mamoulinette.course', 'velodrome'));
  await page.reload();
  // Chaque état du bandeau est noté au passage : « C'est parti ! » ne dure que 2 s.
  await page.evaluate(() => {
    window.__segments = [];
    new MutationObserver(() => {
      const panel = document.querySelector('#near .ride-segment');
      if (!panel || panel.hidden) return;
      const line = `${panel.dataset.tone} : ${[...panel.querySelectorAll('strong, p')].map((e) => e.textContent).join(' | ')}`;
      if (window.__segments.at(-1) !== line) window.__segments.push(line);
    }).observe(document.getElementById('near'), { subtree: true, childList: true, attributes: true });
  });

  const steps = new Steps((step) =>
    page.evaluate((step) => {
      const q = (s) => document.querySelector(s);
      const panel = q('#near .ride-segment');
      const shown = !!panel && !panel.hidden && panel.getClientRects().length > 0;
      const r = shown ? panel.getBoundingClientRect() : undefined;
      const center = q('#hud .hud-center').getBoundingClientRect();
      const texts = (s) => (shown ? [...panel.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => e.textContent) : []);
      // La taille réelle des textes : celle de la feuille, à l'échelle de l'encart.
      const scale = r ? r.width / panel.offsetWidth : 0;
      const sizes = r ? [...panel.querySelectorAll('strong, p, li')].filter((e) => e.getClientRects().length).map((e) => parseFloat(getComputedStyle(e).fontSize) * scale) : [];
      return {
        label: step,
        seen: window.__segments.join(' / '),
        inView: r ? r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 : null,
        // Sur le côté droit, sans toucher au bloc central.
        aside: r ? r.left > innerWidth / 2 && r.left >= center.right - 1 : null,
        records: texts('.seg-records li'),
        rows: texts('.seg-rows li'),
        rank: texts('p.seg-rank').join(''),
        cardAboveBottom: q('#near').getBoundingClientRect().bottom <= q('#hud .hud-bottom').getBoundingClientRect().top,
        phone: matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches,
        smallest: sizes.length ? Math.round(Math.min(...sizes) * 10) / 10 : null,
        // Sur téléphone, le segment prend la place de la carte : pas de repères à y chercher.
        mapMarks: matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches ? null : document.querySelectorAll('#near [data-mark]').length,
      };
    }, step),
  );
  const click = (selector) => page.evaluate((selector) => document.querySelector(selector)?.click(), selector);
  const toggle = () => page.evaluate(() => document.getElementById('ride-toggle')?.textContent?.trim());
  async function until(check, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await check()) return true;
      await sleep(250);
    }
    return false;
  }
  const seen = (pattern) => page.evaluate((source) => window.__segments.some((line) => new RegExp(source).test(line)), pattern.source);
  const capture = (name) => screenshot(page, path.join(ROOT, '.e2e', `segments-${name}-${profile}.png`));

  // Le Hall of fame : « Records » au menu du garage, ou la pastille de l'ancien menu — celui qui est à l'écran.
  const openHall = (p) =>
    until(
      () =>
        p.evaluate(() => {
          if (document.querySelector('#hall[open]')) return true;
          [...document.querySelectorAll('[data-menu="records"], #open-hall')].find((e) => e.getClientRects().length)?.click();
          return false;
        }),
      START_MS,
    );
  const hall = (p) =>
    p.evaluate(() => {
      const dialog = document.getElementById('hall');
      const card = dialog.querySelector('.hall-card');
      const r = card?.getBoundingClientRect();
      return {
        open: dialog.open,
        wearers: [...dialog.querySelectorAll('.hall-wearers b')].map((b) => b.textContent).join(' ; '),
        segments: dialog.querySelectorAll('[data-segment]').length,
        title: dialog.querySelector('.hall-detail h3')?.textContent ?? '',
        rows: dialog.querySelectorAll('.hall-rows li').length,
        message: dialog.querySelector('.hall-message')?.textContent ?? '',
        fits: !!r && r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && card.scrollWidth <= card.clientWidth + 1 && card.scrollHeight <= card.clientHeight + 1,
        targets: [...dialog.querySelectorAll('button')].every((b) => b.offsetHeight >= 44),
      };
    });
  const expectHall = async (label, p, expected) => {
    const ok = (s) => Object.entries(expected).every(([k, v]) => s[k] === v);
    let s;
    if (!(await until(async () => ok((s = await hall(p))), 30_000))) steps.fail(`${label} : ${JSON.stringify(s)}`);
  };

  if (!(await waitForRender(page, BUILD_MS))) steps.fail(`la vue 3D n’est pas prête après ${BUILD_MS / 1000} s`);
  // Ouvert avant que le compte soit connu, il inviterait à se connecter : refermé, puis rouvert.
  const listed = await until(async () => {
    if (!(await openHall(page))) return false;
    if (await until(async () => (await hall(page)).segments > 0, 5_000)) return true;
    await page.keyboard.press('Escape');
    return false;
  }, START_MS);
  if (!listed) steps.fail('le Hall of fame ne montre pas les segments');
  await expectHall('Hall of fame', page, { wearers: 'Personne pour l’instant ; Marie C', segments: 51, title: 'Tour du vélodrome', rows: 1, fits: true, targets: true });
  // Les tours complets ouvrent Montréal et Mont-Tremblant, avec leur damier à la place d'un maillot.
  const laps = await page.evaluate(() => ['tour-gp-montreal', 'tour-tremblant'].map((id) => document.querySelector(`#hall [data-segment="${id}"] [role="img"]`)?.getAttribute('aria-label')));
  if (laps.join() !== 'Tour complet,Tour complet') steps.fail(`Hall of fame, les tours complets : ${JSON.stringify(laps)}`);
  // Les virages de l'Alpe ont leur groupe : du 21 à l'arrivée, avec leur panneau.
  const bends = await page.evaluate(() => [...document.querySelectorAll('#hall [data-segment^="alpe-virage-"]')].map((b) => `${b.querySelector('b').textContent} (${b.querySelector('[role="img"]').getAttribute('aria-label')})`));
  if (bends.length !== 21 || bends[0] !== 'Virage 21 → 20 (Virage)' || bends[20] !== 'Virage 1 → arrivée (Virage)') steps.fail(`Hall of fame, les virages : ${JSON.stringify(bends)}`);
  // Les secteurs, les descentes et l'aller-retour de Tremblant ont leur pictogramme, pas de maillot.
  const behind = await page.evaluate(() => ['secteur-117-labelle', 'descente-117', 'duplessis-aller-retour'].map((id) => document.querySelector(`#hall [data-segment="${id}"] [role="img"]`)?.getAttribute('aria-label')));
  if (behind.join() !== 'Secteur,Descente,Aller-retour') steps.fail(`Hall of fame, secteur, descente et aller-retour : ${JSON.stringify(behind)}`);
  await page.locator('[data-segment="alpe-virage-21"]').click();
  await expectHall('Hall of fame, un virage', page, { title: 'Virage 21 → 20', rows: 0, message: 'Premier temps à poser', fits: true });
  await page.locator('[data-segment="mur"]').click();
  await expectHall('Hall of fame, un autre segment', page, { title: 'Le Mur', rows: 0, message: 'Premier temps à poser', fits: true });
  await capture('hall');
  await page.locator('#hall .hall-cross').click();
  await expectHall('Hall of fame, la croix', page, { open: false });
  // Le maillot détenu : une case parmi les maillots, portée seulement si on la touche ; l'origine la range.
  if ((await page.evaluate(() => document.querySelector('.home').dataset.garage)) === 'ready') {
    const tile = (id) => page.locator(`#garage-wardrobe .gw-piece[data-piece="${id}"]`);
    const state = () =>
      page.evaluate(() => ({
        pressed: document.querySelector('#garage-wardrobe .gw-piece[data-piece="maillot-sprint"]')?.getAttribute('aria-pressed'),
        choice: JSON.parse(localStorage.getItem('mamoulinette.wardrobe') ?? '{"outfit":{}}').outfit['record-choice'] ?? null,
      }));
    const expectJersey = async (label, pressed, choice) => {
      let got;
      if (!(await until(async () => ((got = await state()), got.pressed === pressed && got.choice === choice), 30_000))) steps.fail(`${label} : ${JSON.stringify(got)}`);
    };
    // La carte des nouveautés peut s'ouvrir sur l'accueil à tout moment : la fermer avant le geste qu'elle bloquerait.
    await page.addLocatorHandler(page.locator('#whatsnew-card[open]'), () => page.locator('#whatsnew-card [data-w="go"]').click());
    await page.locator('[data-spot="wardrobe"]').click();
    await expectJersey('maillot détenu, pas porté d’office', 'false', null);
    await tile('maillot-sprint').click();
    await expectJersey('maillot enfilé', 'true', 'on');
    await capture('vestiaire');
    await tile('origine').click();
    await expectJersey('maillot rangé', 'false', null);
    await page.keyboard.press('Escape');
    await until(() => page.evaluate(() => !document.getElementById('garage-wardrobe').hasAttribute('data-open')), 10_000);
  }
  await click('#connect-sim');
  await until(() => page.evaluate(() => document.getElementById('state')?.textContent?.trim() === 'Connecté'), 10_000);
  // Ouvert au moment du départ : il se ferme avec le changement d'écran.
  await click('#open-hall');
  await expectHall('Hall of fame, rouvert', page, { open: true });
  await page.evaluate(() => (location.hash = '#sortie'));
  await expectHall('Hall of fame, au départ', page, { open: false });
  if (!(await until(async () => (await toggle()) === RIDE_STOP, START_MS))) steps.fail('la sortie ne démarre pas');

  if (!(await until(() => seen(/^approach : Tour du vélodrome · 503 m \| Départ dans \d+ m$/), LAP_MS))) steps.fail('le tour ne s’annonce pas');
  const holders = (r) => r.length === 2 && /Marie C/.test(r[0]) && /Paul D/.test(r[1]);
  await until(() => page.evaluate(() => document.querySelectorAll('#near .seg-records li').length === 2), 10_000);
  // La carte se redessine à son rythme (HudPresenter, toutes les 125 ms), après le bandeau : ses repères sont attendus.
  await until(() => page.evaluate(() => matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches || !!document.querySelector('#near [data-mark]')), 10_000);
  await steps.mark('annonce avant la ligne', { inView: true, aside: true, records: holders, smallest: (px) => px >= 12, mapMarks: (n) => n === null || n >= 1 });
  await capture('annonce');

  if (!(await until(() => seen(/^go : C’est parti !/), LAP_MS))) steps.fail('pas de « C’est parti ! » à la ligne');
  if (!(await until(() => seen(/^running : Tour du vélodrome \| [\d:,]+( s)? \| \d+(er|e) sur 6 · 24 h \| Arrivée dans \d+ m/), 30_000))) steps.fail('pas de chrono ou pas de place en direct');
  const phone = await page.evaluate(() => matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches);
  await steps.mark('en plein tour', {
    inView: true,
    aside: true,
    cardAboveBottom: true,
    records: (r) => holders(r) && r.every((t) => /[−+]?[\d:]+,\d( s)?$/.test(t)),
    rows: (r) => r.length === (phone ? 3 : 5) && r.some((t) => t.includes('Toi')),
    smallest: (px) => px >= 12,
  });
  await capture('chrono');

  // Plusieurs segments finissent juste avant un carrefour : son panneau et son nom ne doivent jamais cacher le temps. Forcé
  // et mesuré d'un seul tenant, avant que la sortie ne les remette.
  const junction = await page.evaluate(() => {
    const name = document.querySelector('#near .rn-junction');
    const panel = document.querySelector('#hud [data-h="junction"]');
    const was = [name.hidden, panel.hidden, name.textContent];
    name.hidden = panel.hidden = false;
    name.textContent = 'Le Moulin · 210 m';
    const out = {
      time: document.querySelector('#near .ride-segment p').getClientRects().length > 0,
      cardAboveBottom: document.getElementById('near').getBoundingClientRect().bottom <= document.querySelector('#hud .hud-bottom').getBoundingClientRect().top,
    };
    [name.hidden, panel.hidden, name.textContent] = was;
    return out;
  });
  if (!junction.time) steps.fail('au carrefour, le chrono du segment disparaît');
  if (!junction.cardAboveBottom) steps.fail('au carrefour, l’encart descend sur le bandeau du bas');

  // Sur ordinateur, les petites fenêtres prises en charge : l'encart avec son classement reste au-dessus du bandeau.
  const size = page.viewportSize();
  if (!phone && size.width === 1280) {
    for (const [width, height] of [[1024, 640], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      const fits = await until(() => page.evaluate(() => document.getElementById('near').getBoundingClientRect().bottom <= document.querySelector('#hud .hud-bottom').getBoundingClientRect().top), 10_000);
      if (!fits) steps.fail(`en ${width} × ${height}, l’encart descend sur le bandeau du bas`);
    }
    await page.setViewportSize(size);
  }

  if (!(await until(() => seen(/\| Précédent : [\d:,]+( s)? · 2e$/), LAP_MS))) steps.fail('pas de temps ni de rang au tour suivant');
  await steps.mark('au tour suivant', { inView: true, aside: true, cardAboveBottom: true, smallest: (px) => px >= 12 });
  await capture('temps');
  const [effort] = efforts;
  if (!effort || effort.segmentId !== 'tour-velodrome' || effort.splitsMs.length !== 51 || !(effort.durationMs > 30_000)) steps.fail(`temps non reçu par le serveur : ${JSON.stringify(effort)?.slice(0, 200)}`);

  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();

  const visitor = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  if (!(await openHall(visitor.page))) steps.fail('visiteur : le Hall of fame ne s’ouvre pas');
  await expectHall('visiteur', visitor.page, { segments: 0, message: 'Connecte-toi avec Strava pour voir les records.', fits: true, targets: true });
  await visitor.page.context().close();
  return { trace: { errors: [], steps: steps.list }, failures: steps.failures };
};
