'use strict';
// Progression (docs/design/progression.md), carnet pré-rempli et trainer simulé : le niveau sur la pastille du coureur,
// l'écran Progression qu'elle ouvre (sorties, records, barème, fiche du coureur), puis les points au récapitulatif d'une
// sortie (colonne à droite sur grand écran, bandeau et « Détail » sur téléphone). Rien ne dépasse de l'écran.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

const RIDE_START = 'Démarrer la sortie';
const RIDE_STOP = 'Arrêter la sortie';

/** Trois sorties d'avant, vieilles de quelques jours, aux petits meilleurs : la suivante bat des records. */
function seed(now) {
  return [9, 6, 3].map((ago, i) => {
    const startMs = now - ago * 86_400_000;
    const day = new Date(startMs).toISOString().slice(0, 10);
    return {
      v: 1, id: `vieux${i}`, startMs, endMs: startMs + 3_600_000, updatedAt: startMs, day, startMinute: 720,
      movingS: 3600, pedalingS: 3500, distanceM: 28_000, climbM: 310, workKj: 540, load: 60, ftpW: 200, massKg: 75,
      best: { s5: 20, s60: 15, s300: 10, s1200: 5 }, maxSpeedKmh: 52, spinS: 0, togetherS: 0, courseId: 'col', roads: [], workouts: [], simulated: false,
    };
  });
}

module.exports = async function progress({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const profile = activeProfile()?.name ?? 'desktop';
  // La salle temps réel n'est pas l'affaire de ce scénario : sa connexion est refusée aussitôt.
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());
  // Le trainer simulé ne compte pour rien : pour voir des points, ses sorties sont écrites au carnet comme des vraies.
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      set.call(this, key, key.startsWith('mamoulinette.ride.') ? String(value).replace('"simulated":true', '"simulated":false') : value);
    };
  });
  await page.evaluate((rides) => {
    for (const ride of rides) localStorage.setItem(`mamoulinette.ride.${ride.id}`, JSON.stringify(ride));
    localStorage.setItem('mamoulinette.rides', JSON.stringify({ owner: null, rev: 0, ids: rides.map((r) => r.id), dirty: [] }));
  }, seed(Date.now()));
  await page.reload();

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const press = (selector) => page.evaluate((selector) => document.querySelector(selector)?.click(), selector);
  async function until(check, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await check()) return true;
      await sleep(250);
    }
    return false;
  }
  const count = () => page.evaluate(() => JSON.parse(localStorage.getItem('mamoulinette.rides') ?? '{"ids":[]}').ids.length);

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      const inView = (el) => {
        if (!shown(el)) return false;
        const r = el.getBoundingClientRect();
        return r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
      };
      /** Rien de coupé : chaque élément montré tient dans la boîte qui le masquerait. */
      const clipped = (boxes) =>
        boxes.flatMap((box) =>
          !shown(box)
            ? []
            : [...box.querySelectorAll('*')]
                .filter((el) => shown(el) && !el.closest('svg') && !el.classList.contains('pg-sr'))
                .filter((el) => {
                  const r = el.getBoundingClientRect();
                  const b = box.getBoundingClientRect();
                  return r.width > 0 && (r.bottom > b.bottom + 1.5 || r.right > b.right + 1.5 || r.top < b.top - 1.5 || r.left < b.left - 1.5);
                })
                .map((el) => `${box.className.split(' ')[0]} > ${el.tagName.toLowerCase()}.${el.className} « ${el.textContent.trim().slice(0, 30)} »`),
        );
      const chip = document.getElementById('home-rider-open');
      const screen = document.querySelector('dialog.progress-screen');
      const p = (k) => screen?.querySelector(`[data-p="${k}"]`);
      const recap = [...document.querySelectorAll('dialog.recap')].find((d) => d.open);
      const column = recap?.querySelector('[data-r="progress"]');
      const q = (s) => column?.querySelector(s);
      const home = chip && !screen?.open && !recap && shown(chip);
      return {
        label,
        wide: innerWidth >= 1100,
        low: innerHeight <= 700,
        chip: chip?.getAttribute('aria-label') ?? null,
        chipInView: home ? inView(chip) : null,
        // La pastille ne recouvre ni la marque ni le compte.
        chipClear: home
          ? [...document.querySelectorAll('.home-top > *, .home-chips > *')]
              .filter((el) => el !== chip && !el.contains(chip) && shown(el))
              .every((el) => {
                const a = el.getBoundingClientRect();
                const b = chip.getBoundingClientRect();
                return a.right <= b.left + 0.5 || a.left >= b.right - 0.5 || a.bottom <= b.top + 0.5 || a.top >= b.bottom - 0.5;
              })
          : null,
        chipShows: home ? (shown(chip.querySelector('.lv-badge')) ? 'jeton' : shown(chip.querySelector('.lv-line')) ? 'ligne' : 'rien') : null,
        screen: screen?.open ?? false,
        rides: p('rides')?.children.length ?? 0,
        records: screen?.open ? [...p('records').querySelectorAll('td')].filter((td) => / W$/.test(td.textContent)).length : null,
        rules: screen?.open ? shown(screen.querySelector('.pg-rules')) : null,
        recordsShown: screen?.open ? shown(screen.querySelector('.pg-records')) : null,
        toggle: screen?.open ? shown(p('toggle')) : null,
        screenClipped: screen?.open ? clipped([screen.querySelector('.pg'), ...screen.querySelectorAll('.pg-level, .pg-card')]).join(' | ') : null,
        screenScroll: screen?.open ? screen.querySelector('.pg').scrollHeight > screen.querySelector('.pg').clientHeight + 1 : null,
        screenButtons: screen?.open ? [p('back'), p('rider')].every(inView) : null,
        riderOpen: document.getElementById('rider-dialog')?.open ?? false,
        recap: !!recap,
        points: shown(column) ? q('[data-p="points"]').textContent : null,
        gains: shown(column) ? q('[data-p="gains"]').children.length : null,
        feats: shown(column) ? [...q('[data-p="feats"]').children].filter(shown).length : null,
        gainsShown: shown(column) ? shown(q('[data-p="gains"]')) : null,
        more: shown(column) ? (shown(q('[data-p="more"]')) ? q('[data-p="more"]').textContent : '') : null,
        // Grand écran : la colonne est à droite du reste ; sinon le bandeau est au-dessus des boutons.
        side: shown(column) ? (column.getBoundingClientRect().left >= recap.querySelector('.rc-actions').getBoundingClientRect().right - 1 ? 'colonne' : 'bandeau') : null,
        recapClipped: recap ? clipped([recap.querySelector('.rc-card'), ...(shown(column) ? [column] : [])]).join(' | ') : null,
        recapScroll: recap ? recap.querySelector('.rc-card').scrollHeight > recap.querySelector('.rc-card').clientHeight + 1 : null,
        recapButtons: recap ? [...recap.querySelectorAll('.rc-actions button')].filter(shown).every(inView) : null,
      };
    }, label),
  );
  const capture = (name) => screenshot(page, path.join(ROOT, '.e2e', `progress-${name}-${profile}.png`));

  // L'accueil : le niveau sur la pastille du coureur (la progression se charge à part).
  await page.waitForSelector('#home-rider-open.chip-level[aria-label^="Ma progression"]', { state: 'attached', timeout: 60_000 });
  await sleep(500);
  const home = await steps.mark('accueil : niveau sur la pastille', { chip: /^Ma progression : niveau \d+/, chipInView: true, chipClear: true });
  if (home.chipShows === 'rien') steps.fail('accueil : la pastille ne montre aucun niveau');
  await capture('accueil');

  // L'écran Progression.
  await click('home-rider-open');
  await page.waitForSelector('dialog.progress-screen[open]', { timeout: 20_000 });
  await sleep(300);
  const opened = await steps.mark('écran Progression', { screen: true, rides: 3, records: 8, recordsShown: true, screenClipped: '', screenScroll: false, screenButtons: true });
  if (opened.toggle !== opened.low) steps.fail(`écran Progression : bouton du barème ${opened.toggle ? 'montré' : 'absent'} sur un écran ${opened.low ? 'bas' : 'haut'}`);
  if (!opened.low && !opened.rules) steps.fail('écran Progression : le barème manque sur un écran haut');
  await capture('ecran');
  if (opened.low) {
    await press('dialog.progress-screen [data-p="toggle"]');
    await steps.mark('barème à la place des records', { rules: true, recordsShown: false, screenClipped: '', screenScroll: false });
    await capture('bareme');
    await press('dialog.progress-screen [data-p="toggle"]');
    await steps.mark('retour aux records', { rules: false, recordsShown: true });
  }
  await press('dialog.progress-screen [data-p="rider"]');
  await until(() => page.evaluate(() => document.getElementById('rider-dialog')?.open === true), 20_000);
  await steps.mark('fiche du coureur par-dessus', { riderOpen: true, screen: true });
  await page.evaluate(() => document.getElementById('rider-dialog')?.close());
  await press('dialog.progress-screen [data-p="back"]');
  await steps.mark('retour à l’accueil', { screen: false, riderOpen: false });

  // Une sortie : écrite au carnet au bout de 30 s comptées, ses points au récapitulatif.
  await click('connect-sim');
  await until(() => page.evaluate(() => document.getElementById('state')?.textContent?.trim() === 'Connecté'), 10_000);
  await page.evaluate(() => (location.hash = '#sortie'));
  const ride = () => page.evaluate(() => document.getElementById('ride-toggle')?.textContent?.trim());
  await until(async () => (await ride()) === RIDE_STOP, 10_000);
  await until(async () => (await count()) > 3, 180_000);
  await click('ride-toggle');
  await until(async () => (await ride()) === RIDE_START, 30_000);
  await page.waitForSelector('dialog.recap[open] [data-r="progress"]:not([hidden])', { state: 'attached', timeout: 60_000 });
  await sleep(600);
  const end = await steps.mark('récapitulatif : les points de la sortie', {
    recap: true,
    points: /^\+\d/,
    gains: (n) => n > 0,
    feats: (n) => n > 0,
    recapClipped: '',
    recapScroll: false,
    recapButtons: true,
  });
  await capture('recap');
  if (end.wide) {
    if (end.side !== 'colonne' || end.more !== '' || !end.gainsShown) steps.fail(`récapitulatif large : ${JSON.stringify({ side: end.side, more: end.more, gains: end.gainsShown })}, attendu la colonne avec le détail`);
  } else {
    if (end.side !== 'bandeau' || end.more !== 'Détail' || end.gainsShown || end.feats !== 1) steps.fail(`récapitulatif étroit : ${JSON.stringify({ side: end.side, more: end.more, gains: end.gainsShown, feats: end.feats })}, attendu le bandeau et un seul fait`);
    await press('dialog.recap [data-p="more"]');
    await steps.mark('« Détail »', { more: 'Fermer', gainsShown: true, recapClipped: '', recapScroll: false });
    await capture('detail');
    await press('dialog.recap [data-p="more"]');
    await steps.mark('« Fermer »', { more: 'Détail', gainsShown: false, feats: 1 });
  }

  // De retour à l'accueil, la pastille a suivi.
  await page.reload();
  await page.waitForSelector('#home-rider-open.chip-level[aria-label^="Ma progression"]', { state: 'attached', timeout: 60_000 });
  await page.evaluate(() => (location.hash = '#accueil'));
  await sleep(500);
  await steps.mark('accueil après la sortie', { chipInView: true, chipClear: true, chip: (label) => label !== home.chip });

  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list }, failures: steps.failures };
};
