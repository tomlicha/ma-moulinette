'use strict';
// L'Alpe d'Huez, la vraie, dans le monde des Érables (docs/design/vraies-routes.md) : on la choisit parmi les parcours de l'accueil (sa
// vignette, ou le sélecteur ‹ › qui la remplace sur téléphone couché), son
// titre, son profil et sa carte ; une sortie sur la D 211 avec le trainer simulé (le HUD nomme la route, la pente du
// parcours dépasse 10 % par endroits mais le trainer n'en reçoit jamais plus) ; le choix gardé au rechargement ; le
// retour aux Érables. L'appareil est celui du profil demandé (lib.cjs).
const { openPage, sleep, Steps } = require('../lib.cjs');

const ALPE = 'alpe-dhuez';

module.exports = async function alpe({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  await sleep(1500);

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  // Sur téléphone couché, les vignettes sont masquées : on feuillette avec ›, jusqu'au parcours voulu.
  const pick = (course) =>
    page.evaluate((c) => {
      const thumb = document.querySelector(`.course-thumb[data-course="${c}"]`);
      if (thumb?.getClientRects().length) return thumb.click();
      const next = document.getElementById('home-course-next');
      for (let i = document.querySelectorAll('.course-thumb').length; i > 0 && thumb?.getAttribute('aria-checked') !== 'true'; i--) next?.click();
    }, course);

  const steps = new Steps((label) =>
    page.evaluate(
      ({ label, ALPE }) => {
        const t = (id) => document.getElementById(id)?.textContent?.trim() ?? null;
        const thumb = document.querySelector(`.course-thumb[data-course="${ALPE}"]`);
        thumb?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        // Ce qu'on touche pour choisir : la vignette de l'Alpe, ou sur téléphone les deux flèches ‹ ›.
        const targets = thumb?.getClientRects().length
          ? [thumb]
          : [document.getElementById('home-course-prev'), document.getElementById('home-course-next')];
        const rects = targets.map((e) => e?.getBoundingClientRect());
        return {
          label,
          thumbs: document.querySelectorAll('.course-thumb').length,
          alpeChoosable: !!thumb && rects.every((r) => !!r && r.width > 0 && r.height > 0),
          // Une cible tactile assez grande (44 px) sur tous les appareils.
          alpeTarget: rects.every((r) => !!r && Math.min(r.width, r.height) >= 44),
          selected: document.querySelector('.course-thumb[aria-pressed="true"], .course-thumb.is-selected, .course-thumb[aria-checked="true"]')?.getAttribute('data-course') ?? null,
          homeTitle: t('home-title'),
          kicker: t('home-world-kicker'),
          credit: t('home-credit'),
          summary: t('home-course-summary'),
          rank: t('home-course-rank'),
          spark: !!document.querySelector('#home-course-spark svg path'),
          state: t('state'),
          hud: document.getElementById('hud')?.innerText?.replace(/\s+/g, ' ').slice(0, 300) ?? '',
        };
      },
      { label, ALPE },
    ),
  );

  await steps.mark('accueil', { alpeChoosable: true, alpeTarget: true, thumbs: (n) => n >= 5 });

  await pick(ALPE);
  await sleep(400);
  await steps.mark('Alpe d’Huez choisie', {
    homeTitle: 'Alpe d’Huez',
    kicker: 'Monde · Oisans · Été',
    credit: /OpenStreetMap.*IGN/,
    selected: ALPE,
    summary: /29[,.]\d\s*km · \+1[01]\d0 m/,
    rank: /Parcours 5 \/ 7/,
    spark: true,
  });

  // La carte : l'Alpe à l'ouest l'élargit ; le dessin et le profil tiennent tous deux dans l'écran.
  await click('course-map');
  await sleep(600);
  const map = await page.evaluate(() => {
    const dialog = document.getElementById('map-dialog');
    const plan = document.querySelector('#map-plan svg')?.getBoundingClientRect();
    const profile = document.querySelector('#map-profile svg')?.getBoundingClientRect();
    return {
      open: !!dialog?.open,
      planInWidth: !!plan && plan.left >= 0 && plan.right <= innerWidth,
      profileInWidth: !!profile && profile.right <= innerWidth,
      profileWidth: profile ? Math.round(profile.width) : 0,
      // Tout tient sur un écran, sans défilement : la boîte dans la fenêtre, le plan et chaque élément de la colonne dans la boîte.
      fits: (() => {
        const card = document.querySelector('.map-card');
        if (!card) return false;
        const c = card.getBoundingClientRect();
        const inside = [...document.querySelectorAll('#map-plan svg, .map-side > *')].every((e) => {
          const r = e.getBoundingClientRect();
          return r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.left >= c.left - 1 && r.right <= c.right + 1;
        });
        return inside && c.top >= -1 && c.bottom <= innerHeight + 1 && card.scrollHeight <= card.clientHeight + 1;
      })(),
      names: document.querySelector('#map-plan svg')?.textContent ?? '',
      // Les lieux réels (OpenStreetMap) : un pictogramme sur le plan, un point sur le profil.
      sites: [...document.querySelectorAll('#map-plan svg .map-site title')].map((e) => e.textContent),
      profileSites: document.querySelectorAll('#map-profile svg .profile-site').length,
    };
  });
  if (!map.open || !map.fits || !map.planInWidth || !map.profileInWidth || map.profileWidth < 200) steps.failures.push(`carte de l’Alpe mal placée : ${JSON.stringify({ ...map, names: undefined })}`);
  for (const name of ['Village', 'Le Bourg-d’Oisans', 'Alpe d’Huez']) if (!map.names.includes(name)) steps.failures.push(`carte : « ${name} » absent`);
  for (const name of ['Église Saint-Ferréol', 'Église Sainte-Anne de Huez']) if (!map.sites.includes(name)) steps.failures.push(`carte : repère « ${name} » absent`);
  if (map.profileSites < 3) steps.failures.push(`profil de l’Alpe : ${map.profileSites} repères au lieu d’au moins 3`);
  await click('map-close');

  // Une sortie sur l'Alpe : le trajet part du Bourg-d'Oisans, sur la D 211.
  await click('connect-sim');
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && (await page.evaluate(() => document.getElementById('state')?.textContent?.trim())) !== 'Connecté') await sleep(100);
  await click('ride-toggle');
  await page.evaluate(() => (location.hash = '#sortie'));
  await sleep(2500);
  await steps.mark('sortie sur l’Alpe', { hud: /Alpe d’Huez/ });
  // La carte de l'encart trace la route choisie assez loin pour sortir du cadre, même repliée en lacets : on mesure la
  // longueur du tracé, rapportée à l'échelle de la carte (620 m de haut).
  const ahead = await page.evaluate(() => {
    // Le tracé plein de la route devant : large, sans remplissage, et sans l'opacité de la route derrière.
    const svg = document.querySelector('svg[aria-label^="Carte : ta position"]');
    const path = [...(svg?.querySelectorAll('path[stroke="#C2410C"], path[stroke="#5BE3C9"]') ?? [])].find((p) => !p.hasAttribute('stroke-opacity'));
    return path ? Math.round((path.getTotalLength() * 620) / Number(svg.getAttribute('height'))) : 0;
  });
  if (ahead < 2500) steps.failures.push(`carte de la sortie : route devant tracée sur ${ahead} m au lieu d’au moins 2 500`);
  // Le carrefour du Village a cinq routes (annoncé aussi depuis le téléphérique) : aucun nom ni résumé coupé, tout dans
  // l'écran. Le panneau est rempli à la main, avec les classes du HUD : rouler jusqu'au Village prendrait des minutes.
  const junction = await page.evaluate(() => {
    const panel = document.querySelector('[data-h="junction"]');
    Object.defineProperty(panel, 'hidden', { configurable: true, get: () => false, set() {} });
    panel.removeAttribute('hidden');
    const names = ['Route du Lac', 'Le Mur', 'La Vallée', 'Le Canal', 'Vallée de la Romanche'];
    const option = (n) => `<button class="hud-junction-opt"><span class="arrow">↑</span><span class="nm">${n}</span><span class="meta"><span class="m-base">3,0 km · +3,3 %</span><span class="m-climb"> · +100 m</span></span></button>`;
    panel.innerHTML = `<div class="hud-junction-head"><span data-role="dist">dans 100 m</span></div><div class="hud-junction-opts">${names.map(option).join('')}</div>`;
    const box = panel.getBoundingClientRect();
    const cut = [...panel.querySelectorAll('.nm, .meta')]
      .filter((e) => e.getClientRects().length && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 6))
      .map((e) => e.textContent);
    const result = { cut, inScreen: box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight };
    delete panel.hidden;
    panel.hidden = true;
    return result;
  });
  if (junction.cut.length || !junction.inScreen) steps.failures.push(`carrefour à cinq routes illisible : ${JSON.stringify(junction)}`);
  await click('ride-toggle'); // arrêt : le récapitulatif s'ouvre
  await sleep(500);
  await page.evaluate(() => document.querySelector('#recap')?.close?.());
  await page.evaluate(() => (location.hash = '#accueil'));
  await sleep(300);

  // Le choix tient au rechargement.
  await page.reload({ waitUntil: 'load' });
  await sleep(1500);
  await steps.mark('rechargée : toujours l’Alpe', { homeTitle: 'Alpe d’Huez' });

  // Retour au Col : même monde, la vue 3D reste, sans erreur.
  await pick('col');
  await sleep(600);
  await steps.mark('retour au Col des Érables', { homeTitle: 'Col des Érables', kicker: 'Monde · Automne', credit: '' });

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: steps.list, log: [] }, failures };
};
