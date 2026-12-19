'use strict';
// Le parcours vélo de l'IRONMAN 70.3 Mont-Tremblant, le vrai, dans le monde des Érables (docs/design/vraies-routes.md) :
// on le choisit parmi les parcours de l'accueil (sa vignette, ou le sélecteur ‹ › qui la remplace sur téléphone couché),
// son titre, ses crédits, son profil et sa carte (cadrée sur les Érables et Mont-Tremblant, sans l'Alpe) ; une sortie
// depuis la station avec le trainer simulé ; le choix gardé au rechargement ; le retour aux Érables. L'appareil est
// celui du profil demandé (lib.cjs).
const { openPage, sleep, Steps } = require('../lib.cjs');

const TREMBLANT = 'tremblant';

module.exports = async function tremblant({ browser, url }) {
  // Les vérifications d'été (« Fin d'été », « Automne ») valent toute l'année : l'hiver se teste dans hiver.cjs.
  const summer = `${url}${url.includes('?') ? '&' : '?'}hiver=0`;
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, summer);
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
      ({ label, TREMBLANT }) => {
        const t = (id) => document.getElementById(id)?.textContent?.trim() ?? null;
        const thumb = document.querySelector(`.course-thumb[data-course="${TREMBLANT}"]`);
        thumb?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        // Ce qu'on touche pour choisir : la vignette de Mont-Tremblant, ou sur téléphone les deux flèches ‹ ›.
        const targets = thumb?.getClientRects().length
          ? [thumb]
          : [document.getElementById('home-course-prev'), document.getElementById('home-course-next')];
        const rects = targets.map((e) => e?.getBoundingClientRect());
        return {
          label,
          thumbs: document.querySelectorAll('.course-thumb').length,
          choosable: !!thumb && rects.every((r) => !!r && r.width > 0 && r.height > 0),
          // Une cible tactile assez grande (44 px) sur tous les appareils.
          target: rects.every((r) => !!r && Math.min(r.width, r.height) >= 44),
          // La vignette a son propre dessin (le mont, ses pistes et le lac), pas celui d'un autre parcours.
          art: !!thumb?.querySelector('svg [fill="url(#course-thumb-tremblant-skyT)"]'),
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
      { label, TREMBLANT },
    ),
  );

  await steps.mark('accueil', { choosable: true, target: true, art: true, thumbs: (n) => n >= 6 });

  await pick(TREMBLANT);
  await sleep(400);
  await steps.mark('Mont-Tremblant choisi', {
    homeTitle: 'Mont-Tremblant 70.3',
    kicker: 'Monde · Laurentides · Automne',
    credit: /OpenStreetMap.*Ressources naturelles Canada/,
    selected: TREMBLANT,
    summary: /9[01][,.]\d\s*km · \+[89]\d0 m/,
    rank: /Parcours 6 \/ 7/,
    spark: true,
  });

  // La carte : les Érables à l'ouest, Mont-Tremblant à l'est, sans l'Alpe ; le dessin et le profil tiennent dans l'écran.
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
  if (!map.open || !map.fits || !map.planInWidth || !map.profileInWidth || map.profileWidth < 200) steps.failures.push(`carte de Mont-Tremblant mal placée : ${JSON.stringify({ ...map, names: undefined })}`);
  for (const name of ['La Rive', 'Station Mont-Tremblant', 'Labelle', 'Saint-Jovite', 'Lac-Supérieur']) if (!map.names.includes(name)) steps.failures.push(`carte : « ${name} » absent`);
  for (const name of ['Chapelle Saint-Bernard', 'Monument Ironman', 'Église de Saint-Jovite']) if (!map.sites.includes(name)) steps.failures.push(`carte : repère « ${name} » absent`);
  if (map.profileSites < 3) steps.failures.push(`profil de Mont-Tremblant : ${map.profileSites} repères au lieu d’au moins 3`);
  await click('map-close');

  // Une sortie : le trajet part de la station, par le chemin des Voyageurs.
  await click('connect-sim');
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && (await page.evaluate(() => document.getElementById('state')?.textContent?.trim())) !== 'Connecté') await sleep(100);
  await click('ride-toggle');
  await page.evaluate(() => (location.hash = '#sortie'));
  await sleep(2500);
  await steps.mark('sortie à Mont-Tremblant', { hud: /Mont-Tremblant|Chemin des Voyageurs/ });
  await click('ride-toggle'); // arrêt : le récapitulatif s'ouvre
  await sleep(500);
  await page.evaluate(() => document.querySelector('#recap')?.close?.());
  await page.evaluate(() => (location.hash = '#accueil'));
  await sleep(300);

  // Le choix tient au rechargement.
  await page.reload({ waitUntil: 'load' });
  await sleep(1500);
  await steps.mark('rechargée : toujours Mont-Tremblant', { homeTitle: 'Mont-Tremblant 70.3' });

  // Retour au Col : même monde, sans erreur.
  await pick('col');
  await sleep(600);
  await steps.mark('retour au Col des Érables', { homeTitle: 'Col des Érables', kicker: 'Monde · Automne', credit: '' });

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: steps.list, log: [] }, failures };
};
