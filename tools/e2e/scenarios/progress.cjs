'use strict';
// Progression (docs/design/progression.md), carnet pré-rempli et trainer simulé : le niveau sur la pastille du coureur,
// l'écran Progression qu'elle ouvre (la montée : niveau, bornes, barre du bas et ses panneaux, pièces du niveau qui vient,
// énigme, fiche du coureur), puis les points au récapitulatif d'une
// sortie (colonne à droite sur grand écran, bandeau et « Détail » sur téléphone). Puis le vestiaire (choix d'une pièce,
// tenue gardée), le mur des défis, le bandeau d'un défi réussi en route et sa découverte à la fin. Rien ne dépasse de l'écran.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

const RIDE_START = 'Démarrer la sortie';
const RIDE_STOP = 'Arrêter la sortie';

/**
 * Les jours du calendrier qui débloquent un défi (« Lutin » le 25 décembre, « Réveillon » le 31, « Bissextile » le 29 février),
 * remplacés par un jour ordinaire proche : sinon un second écran de découverte suit celui du mont Royal, ces jours-là seulement.
 */
const ORDINARY_DAYS = { '12-25': '12-23', '12-31': '12-30', '02-29': '02-27' };

/**
 * Le temps qu'un écran peut mettre à répondre. En ancien menu, la vue 3D de la sortie se construit derrière lui : sans GPU, elle
 * fige la page plus de 20 s sur un runner chargé, en densité 2 (profil mac), alors que l'écran est déjà ouvert.
 */
const FROZEN_MS = 60_000;

/** Trois sorties d'avant, vieilles de quelques jours, aux petits meilleurs : la suivante bat des records. */
function seed(now) {
  return [9, 6, 3].map((ago, i) => {
    const startMs = now - ago * 86_400_000;
    const day = new Date(startMs).toISOString().slice(0, 10).replace(/\d\d-\d\d$/, (d) => ORDINARY_DAYS[d] ?? d);
    return {
      v: 1, id: `vieux${i}`, startMs, endMs: startMs + 3_600_000, updatedAt: startMs, day, startMinute: 720,
      movingS: 3600, pedalingS: 3500, distanceM: 28_000, climbM: 60, workKj: 540, load: 60, ftpW: 200, massKg: 75,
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
  await page.addInitScript((ordinary) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      let kept = value;
      if (key.startsWith('mamoulinette.ride.') && String(value).includes('"simulated":true')) {
        const ride = JSON.parse(value);
        // À midi quel que soit le fuseau (pas de « L'aube » surprise), avec la montée qui passe le mont Royal (3 × 60 m avant).
        // Un jour ordinaire aussi (ORDINARY_DAYS).
        const day = ride.day.replace(/\d\d-\d\d$/, (d) => ordinary[d] ?? d);
        // Dix minutes de plus à pédaler : la sortie, trop courte sinon, rapporte des gouttes au récapitulatif.
        kept = JSON.stringify({ ...ride, day, simulated: false, startMinute: 720, climbM: ride.climbM + 100, movingS: ride.movingS + 600, pedalingS: ride.pedalingS + 600 });
      }
      set.call(this, key, kept);
    };
  }, ORDINARY_DAYS);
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
      // Le niveau se lit sur l'entrée « Moi » du menu du garage ; la pastille du coureur, elle, reste à l'ancien menu.
      const me = document.querySelector('#garage-menu:not([hidden]) [data-menu="me"]');
      const chip = me && document.documentElement.dataset.home !== 'classic' ? me : document.getElementById('home-rider-open');
      const screen = document.querySelector('dialog.progress-screen');
      const p = (k) => screen?.querySelector(`[data-p="${k}"]`);
      const recap = [...document.querySelectorAll('dialog.recap')].find((d) => d.open);
      const column = recap?.querySelector('[data-r="progress"]');
      const q = (s) => column?.querySelector(s);
      const home = chip && !screen?.open && !recap && shown(chip);
      return {
        label,
        wide: innerWidth >= 1100,
        chip: document.getElementById('home-rider-open')?.getAttribute('aria-label') ?? null,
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
        chipShows: home ? (shown(chip.querySelector('.lv-badge, i')) ? 'jeton' : shown(chip.querySelector('.lv-line')) ? 'ligne' : 'rien') : null,
        screen: screen?.open ?? false,
        rides: p('rides')?.children.length ?? 0,
        records: screen?.open ? [...p('records').querySelectorAll('td')].filter((td) => / W$/.test(td.textContent)).length : null,
        panel: screen?.open ? ([...screen.querySelectorAll('[data-panel]')].find(shown)?.dataset.panel ?? (shown(p('reward')) ? 'reward' : '')) : null,
        offers: screen?.open ? [...screen.querySelectorAll('.cb-offer')].filter(shown).length : null,
        markers: screen?.open ? screen.querySelectorAll('[data-marker]').length : null,
        // Chaque chose posée sur la montée tient à l'écran, et rien n'y recouvre autre chose.
        screenOut: screen?.open && !p('front').inert ? ['back', 'nav', 'level', 'next', 'summit', 'balloon', 'dock'].filter((k) => !inView(p(k))).join(' ') : null,
        screenOver: screen?.open && !p('front').inert
          ? ['back', 'nav', 'level', 'next', 'summit', 'balloon', 'dock']
              .flatMap((k, i, all) => all.slice(i + 1).map((other) => [k, other]))
              .filter(([a, b]) => {
                const r = p(a).getBoundingClientRect();
                const o = p(b).getBoundingClientRect();
                return o.left < r.right - 1 && o.right > r.left + 1 && o.top < r.bottom - 1 && o.bottom > r.top + 1;
              })
              .map((pair) => pair.join('/'))
              .join(' ')
          : null,
        screenClipped: screen?.open
          ? clipped([...screen.querySelectorAll('.cb-level, .cb-next, .cb-summit, .cb-dock, .cb-panel, .cb-reward')].filter(shown)).join(' | ')
          : null,
        riderOpen: document.getElementById('rider-dialog')?.open ?? false,
        riderPanel: document.getElementById('garage-rider')?.hasAttribute('data-open') ?? false,
        recap: !!recap,
        points: shown(column) ? q('[data-p="points"]').textContent : null,
        drops: shown(column) ? q('[data-p="drops"]').textContent : null,
        gains: shown(column) ? q('[data-p="gains"]').children.length : null,
        feats: shown(column) ? [...q('[data-p="feats"]').children].filter(shown).length : null,
        gainsShown: shown(column) ? shown(q('[data-p="gains"]')) : null,
        more: shown(column) ? (shown(q('[data-p="more"]')) ? q('[data-p="more"]').textContent : '') : null,
        // Grand écran : la colonne est à droite du reste ; sinon le bandeau est au-dessus des boutons.
        side: shown(column) ? (column.getBoundingClientRect().left >= recap.querySelector('.rc-actions').getBoundingClientRect().right - 1 ? 'colonne' : 'bandeau') : null,
        recapClipped: recap ? clipped([recap.querySelector('.rc-card'), ...(shown(column) ? [column] : [])]).join(' | ') : null,
        recapScroll: recap ? recap.querySelector('.rc-card').scrollHeight > recap.querySelector('.rc-card').clientHeight + 1 : null,
        recapButtons: recap ? [...recap.querySelectorAll('.rc-actions button')].filter(shown).every(inView) : null,
        // Le titre n'est pas écrasé par les pastilles (plateforme, archive, blocs) : au moins 300 px de large, deux lignes au plus.
        recapTitleOk: (() => {
          const h = recap?.querySelector('h2');
          if (!h || !shown(h)) return null;
          const box = h.getBoundingClientRect();
          return box.width >= 300 && box.height <= 2 * parseFloat(getComputedStyle(h).fontSize) * 1.2;
        })(),
      };
    }, label),
  );
  /**
   * L'état du vestiaire (« Ta tenue » sans le garage : `view` outfit ou choice), du mur des défis (`view` challenges) et de
   * la découverte, avec ce qui dépasse de l'écran.
   */
  const closet = new Steps((label) =>
    page.evaluate((label) => {
      const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      const outside = (root) =>
        [...root.querySelectorAll('button, h2, h3, p, b, .cl-card, .cl-defi, .gw-tile')]
          .filter(shown)
          .filter((el) => {
            const r = el.getBoundingClientRect();
            const box = el.closest('.cl-card, .cl-defi, .cl, .dc, .garage-panel, .ws-stage').getBoundingClientRect();
            const out = (b) => r.left < b.left - 1.5 || r.top < b.top - 1.5 || r.right > b.right + 1.5 || r.bottom > b.bottom + 1.5;
            return out(box) || out({ left: 0, top: 0, right: innerWidth, bottom: innerHeight });
          })
          .map((el) => `${el.className || el.tagName} « ${el.textContent.trim().slice(0, 30)} »`)
          .join(' | ');
      const dressing = document.querySelector('dialog.wardrobe-screen[open]');
      const challenges = document.querySelector('dialog.closet-screen[open]');
      const found = document.querySelector('dialog.discovery-screen');
      const q = (selector) => dressing?.querySelector(selector) ?? null;
      const count = (selector) => dressing?.querySelectorAll(selector).length ?? 0;
      const body = q('.gw-body');
      const wardrobe = JSON.parse(localStorage.getItem('mamoulinette.wardrobe') ?? '{"choices":{},"outfit":{}}');
      return {
        label,
        open: !!(dressing || challenges),
        view: dressing ? body.dataset.mode : challenges ? 'challenges' : null,
        slots: count('.gw-slot'),
        pieces: count('.gw-piece'),
        origin: q('[data-piece="origine"]')?.textContent ?? '',
        toChoose: shown(q('[data-c="choose"]')) ? q('[data-c="choose"]').textContent : '',
        offers: count('.gw-offer'),
        cards: challenges ? [...challenges.querySelectorAll('.cl-defi')].filter(shown).length : 0,
        done: challenges ? challenges.querySelectorAll('.cl-defi.cl-done').length : 0,
        detail: shown(challenges?.querySelector('[data-c="detail"]')) ? challenges.querySelector('[data-c="detail"]').textContent : '',
        outside: dressing
          ? [outside(dressing), body.scrollHeight > body.clientHeight + 1 ? 'panneau qui déborde' : ''].filter(Boolean).join(' | ')
          : challenges
            ? outside(challenges)
            : '',
        choices: Object.keys(wardrobe.choices).length,
        worn: Object.values(wardrobe.outfit).join(','),
        runWorn: Object.values(wardrobe.runOutfit ?? {}).join(','),
        figure: wardrobe.figure ?? 'm',
        figurePressed: q('.gw-switch[aria-label="Personnage"] [aria-pressed="true"]')?.dataset.key ?? '',
        slotTitle: q('.gw-slot-head b')?.textContent ?? '',
        turn: dressing ? (q('.ws-stage').dataset.turn ?? '0') : '',
        discovery: found?.open ? found.querySelector('[data-d="title"]').textContent : '',
        discoveryOutside: found?.open ? outside(found) : '',
      };
    }, label),
  );
  /** Le bandeau d'un défi pendant la sortie : entier à l'écran, sans recouvrir le reste du HUD ni les commandes. */
  const installBannerMeasure = () =>
    page.evaluate(() => {
      window.__measureBanner = () => {
        const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
        const el = document.querySelector('#hud .hud-challenge');
        if (!shown(el)) return { banner: '', inView: null, over: '', cut: '' };
        const r = el.getBoundingClientRect();
        const over = ['#hud .hud-center', '#hud .hud-left', '#hud .hud-bottom', '#hud .hud-message', '#hud .hud-junction', '#ride-menu-open', '#near'].filter((selector) => {
          const other = document.querySelector(selector);
          if (!shown(other)) return false;
          const o = other.getBoundingClientRect();
          return o.left < r.right - 1 && o.right > r.left + 1 && o.top < r.bottom - 1 && o.bottom > r.top + 1;
        });
        const title = el.querySelector('[data-hc="title"]');
        return {
          banner: `${title.textContent} ${el.querySelector('[data-hc="points"]').textContent}`,
          inView: r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
          over: over.join(' '),
          cut: title.scrollWidth > title.clientWidth + 1 ? title.textContent : '',
        };
      };
    });
  /** Relève le bandeau dans la page, 600 ms après son apparition : il ne reste que 6 s, qu'un aller-retour du test peut dépasser sur un poste chargé.
   * Sur un poste chargé, son entrée (il descend de 14 px) peut ne pas être finie à 600 ms : on attend la fin de l'animation. */
  const watchBanner = () =>
    page.evaluate(() => {
      const el = document.querySelector('#hud .hud-challenge');
      const observer = new MutationObserver(() => {
        if (el.hidden) return;
        observer.disconnect();
        setTimeout(async () => {
          await Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {})));
          window.__bannerSeen = window.__measureBanner();
        }, 600);
      });
      observer.observe(el, { attributes: true, attributeFilter: ['hidden'] });
    });
  let bannerSeen = null;
  const banner = new Steps(async (label) => ({ label, ...(bannerSeen ?? (await page.evaluate(() => window.__measureBanner()))) }));
  const capture = (name) => screenshot(page, path.join(ROOT, '.e2e', `progress-${name}-${profile}.png`));

  // L'accueil : le niveau sur « Moi », au menu du garage (la progression se charge à part).
  await page.waitForSelector('#home-rider-open.chip-level[aria-label^="Ma progression"]', { state: 'attached', timeout: 60_000 });
  await page.waitForSelector('#garage-menu:not([hidden])', { state: 'attached', timeout: 60_000 });
  await sleep(500);
  const home = await steps.mark('accueil : niveau sur la pastille', { chip: /^Ma progression : niveau \d+/, chipInView: true, chipClear: true });
  if (home.chipShows === 'rien') steps.fail('accueil : « Moi » ne montre aucun niveau');
  await capture('accueil');

  // L'écran Progression : la montée.
  await click('home-rider-open');
  await page.waitForSelector('dialog.progress-screen[open]', { timeout: FROZEN_MS });
  await sleep(500);
  await steps.mark('écran Progression', { screen: true, panel: '', markers: (n) => n >= 2, screenOut: '', screenOver: '', screenClipped: '' });
  await capture('ecran');
  // La barre du bas ouvre la semaine, les sorties, les records et le barème.
  for (const [name, extra] of [['week', {}], ['rides', { rides: 3 }], ['records', { records: 8 }], ['rules', {}]]) {
    await press(`dialog.progress-screen [data-open="${name}"]`);
    await sleep(200);
    await steps.mark(`panneau ${name}`, { panel: name, screenClipped: '', ...extra });
    await capture(name);
    await press('dialog.progress-screen [data-p="close"]');
  }
  // Le sommet et la montgolfière.
  for (const [button, name] of [['summit', 'summit'], ['balloon', 'riddle']]) {
    await press(`dialog.progress-screen [data-p="${button}"]`);
    await sleep(200);
    await steps.mark(`panneau ${name}`, { panel: name, screenClipped: '' });
    await capture(name);
    await press('dialog.progress-screen [data-p="close"]');
  }
  // La carte du niveau : un choix attend (niveau 2), les trois pièces en plein écran. Échap les referme sans quitter la montée.
  await press('dialog.progress-screen [data-p="next"]');
  await sleep(300);
  await steps.mark('les trois pièces', { panel: 'reward', offers: 3, screenClipped: '' });
  await capture('pieces');
  await page.keyboard.press('Escape');
  await steps.mark('Échap referme les pièces', { screen: true, panel: '', screenOut: '', screenOver: '' });
  // « Fermer » aussi, depuis les pièces.
  await press('dialog.progress-screen [data-p="next"]');
  await press('dialog.progress-screen [data-p="rewardClose"]');
  await steps.mark('pièces refermées', { screen: true, panel: '' });
  await until(() => page.evaluate(() => !!document.querySelector('.home')?.dataset.garage), 60_000);
  const inGarage = await page.evaluate(() => document.querySelector('.home').dataset.garage === 'ready');
  await press('dialog.progress-screen [data-p="rider"]');
  console.log(`  « Ta fiche » : ${inGarage ? 'au garage' : 'fenêtre (sans scène)'}`);
  if (inGarage) {
    // Au garage, « Ta fiche » ferme la Progression et ouvre le panneau du coureur.
    await until(() => page.evaluate(() => document.getElementById('garage-rider')?.hasAttribute('data-open') === true), 20_000);
    await steps.mark('fiche du coureur au garage', { riderPanel: true, riderOpen: false, screen: false });
    await page.keyboard.press('Escape');
    await sleep(400);
    await steps.mark('Échap ferme la fiche', { riderPanel: false });
    await click('home-rider-open');
    await page.waitForSelector('dialog.progress-screen[open]', { timeout: FROZEN_MS });
  } else {
    await until(() => page.evaluate(() => document.getElementById('rider-dialog')?.open === true), 20_000);
    await steps.mark('fiche du coureur par-dessus', { riderOpen: true, screen: true });
    await page.evaluate(() => document.getElementById('rider-dialog')?.close());
  }
  // Le vestiaire au garage (garage prêt) : « Vestiaire » ferme la Progression et ouvre le panneau du garage ; un niveau
  // attend : une offre s'essaie sans rien enregistrer, « Plus tard » la retire, « Je la prends » la garde. « Défis » ouvre
  // de même la vitrine du garage. L'ancien écran se teste ensuite en ancien menu : il reste le secours.
  const dressing = (label, want) =>
    page
      .evaluate(() => {
        const p = document.getElementById('garage-wardrobe');
        const b = document.getElementById('garage-wardrobe-body');
        const r = p.getBoundingClientRect();
        const w = JSON.parse(localStorage.getItem('mamoulinette.wardrobe') ?? '{"choices":{},"outfit":{}}');
        return {
          open: p.hasAttribute('data-open'),
          mode: b.dataset.mode ?? '',
          offers: b.querySelectorAll('.gw-offer').length,
          trying: b.querySelector('.gw-offer[aria-pressed="true"]')?.dataset.piece ?? '',
          fits: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && b.scrollHeight <= b.clientHeight + 1,
          progress: !!document.querySelector('dialog.progress-screen[open]'),
          closetOpen: !!document.querySelector('dialog.closet-screen[open], dialog.wardrobe-screen[open]'),
          choices: Object.keys(w.choices).length,
          worn: Object.values(w.outfit).join(','),
        };
      })
      .then((s) => {
        const wrong = Object.entries(want).filter(([k, v]) => s[k] !== v);
        if (wrong.length) steps.fail(`${label} : ${wrong.map(([k]) => `${k} = ${s[k]}`).join(', ')}`);
        return s;
      });
  if (inGarage) {
    await press('dialog.progress-screen [data-p="outfit"]');
    // Le panneau a fini de glisser (une machine lente, occupée aux photos des pièces, l'allonge).
    await until(() => page.evaluate(() => {
      const p = document.getElementById('garage-wardrobe');
      const r = p.getBoundingClientRect();
      return p.hasAttribute('data-open') && r.left >= -1 && r.right <= innerWidth + 1 && p.getAnimations().length === 0;
    }), 20_000);
    await sleep(300);
    await dressing('vestiaire au garage', { open: true, progress: false, mode: 'outfit', fits: true, choices: 0 });
    await capture('garage-vestiaire');
    await press('#garage-wardrobe [data-c="choose"]');
    await sleep(300);
    await dressing('choix au garage', { mode: 'choice', offers: 3, fits: true });
    await press('#garage-wardrobe .gw-offer');
    await sleep(300);
    await dressing('offre essayée, rien d’enregistré', { trying: 'jersey-corail', choices: 0, worn: '' });
    await capture('garage-essai');
    await press('#garage-wardrobe [data-c="later"]');
    await sleep(300);
    await dressing('plus tard : rien d’enregistré', { mode: 'outfit', trying: '', choices: 0, worn: '' });
    await press('#garage-wardrobe [data-c="choose"]');
    await press('#garage-wardrobe .gw-offer');
    await press('#garage-wardrobe [data-c="take"]');
    await sleep(500);
    await dressing('je la prends : gardée', { choices: 1, worn: 'jersey-corail', trying: '' });
    await page.keyboard.press('Escape');
    await sleep(400);
    await dressing('Échap ferme le vestiaire', { open: false });
    await click('home-rider-open');
    await page.waitForSelector('dialog.progress-screen[open]', { timeout: FROZEN_MS });
    await press('dialog.progress-screen [data-p="challenges"]');
    await until(() => page.evaluate(() => {
      const p = document.getElementById('garage-showcase');
      const r = p.getBoundingClientRect();
      // La Vue de la vitrine se charge à la première ouverture : attendre ses places, pas seulement le panneau.
      const placed = document.querySelectorAll('#garage-places .gs-place:not([hidden])').length === 22;
      return placed && p.hasAttribute('data-open') && r.left >= -1 && r.right <= innerWidth + 1 && p.getAnimations().length === 0;
    }), 30_000);
    const showcase = await page.evaluate(() => ({
      progress: !!document.querySelector('dialog.progress-screen[open]'),
      closetOpen: !!document.querySelector('dialog.closet-screen[open]'),
      count: document.getElementById('garage-showcase-kicker').textContent,
      places: document.querySelectorAll('#garage-places .gs-place').length,
    }));
    if (showcase.progress || showcase.closetOpen || showcase.count !== '0 sur 22' || showcase.places !== 22) steps.fail(`« Défis » : vitrine du garage ${JSON.stringify(showcase)}`);
    await capture('garage-vitrine');
    await page.keyboard.press('Escape');
    await sleep(400);
    if (await page.evaluate(() => document.getElementById('garage-showcase').hasAttribute('data-open'))) steps.fail('Échap ne ferme pas la vitrine');
    // L'ancien écran, en ancien menu.
    await click('home-style-chip');
    await until(() => page.evaluate(() => document.documentElement.dataset.home === 'classic'), 20_000);
    await click('home-rider-open');
    await page.waitForSelector('dialog.progress-screen[open]', { timeout: FROZEN_MS });
    await sleep(300);
  }
  // « Ta tenue » sans le garage : le même panneau sur son écran. Un choix attend (s'il n'a pas été pris au garage), la pièce
  // prise est portée et gardée.
  const wr = (selector) => press(`dialog.wardrobe-screen ${selector}`);
  const openOutfit = async () => {
    await press('dialog.progress-screen [data-p="outfit"]');
    await page.waitForSelector('dialog.wardrobe-screen[open]', { timeout: FROZEN_MS });
    await sleep(800);
  };
  const closeOutfit = () => wr('[data-w="close"]');
  await openOutfit();
  await sleep(700);
  await closet.mark('vestiaire', { open: true, view: 'outfit', slots: 7, pieces: inGarage ? 3 : 2, toChoose: inGarage ? '' : /à choisir/, outside: '' });
  await capture('vestiaire');
  // Le coureur tourne : aux flèches à l'écran, au clavier, et en glissant le pointeur enfoncé (le doigt réel se vérifie sur l'appareil).
  await wr('[data-w="turnRight"]');
  await closet.mark('flèche à droite', { turn: '45', outside: '' });
  await wr('[data-w="turnLeft"]');
  await page.keyboard.press('ArrowLeft');
  await closet.mark('flèche à gauche puis clavier', { turn: '315' });
  // Le coureur se redessine à chaque quart de tour : sans GPU, la page peut rester figée plus que les 5 s du délai ordinaire.
  const mirror = await page.locator('dialog.wardrobe-screen .ws-stage').boundingBox({ timeout: FROZEN_MS });
  const at = { x: mirror.x + mirror.width / 2, y: mirror.y + mirror.height / 3 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 135, at.y, { steps: 9 });
  await page.mouse.up();
  await page.mouse.move(at.x, at.y);
  await sleep(300);
  await closet.mark('glissé de 135 px, relâché', { turn: '90' });
  await capture('vestiaire-tourne');
  if (!inGarage) {
    await wr('[data-c="choose"]');
    await sleep(300);
    await closet.mark('choisir sa pièce', { view: 'choice', offers: 3, outside: '' });
    await capture('choix');
    await wr('.gw-offer');
    await wr('[data-c="take"]');
    await sleep(500);
    await closet.mark('pièce prise', { choices: 1, worn: 'jersey-corail' });
    await wr('[data-c="later"]'); // s'il reste un niveau à choisir
    await sleep(300);
  }
  await closet.mark('de retour à la tenue', { view: 'outfit', pieces: (n) => n >= 2, outside: '' });
  await wr('[data-piece="origine"]');
  await closet.mark('tenue d’origine', { worn: '' });
  await wr('[data-piece="jersey-corail"]');
  await closet.mark('maillot remis', { worn: 'jersey-corail' });
  // Les gants : mains nues au départ, une paire grise donnée à tous ; revenir à l'origine remet les mains nues.
  await wr('.gw-slot[data-slot="glove"]');
  await sleep(300);
  await closet.mark('emplacement des gants', { view: 'outfit', pieces: 2, origin: /Mains nues/, outside: '' });
  await capture('gants');
  await wr('[data-piece="gants-gris"]');
  await closet.mark('gants gris portés', { worn: /gants-gris/ });
  await wr('[data-piece="origine"]');
  await closet.mark('mains nues', { worn: 'jersey-corail' });
  // Les lunettes : le grand écran à l'origine, « Sans lunettes » donné à tous ; revenir à l'origine remet le grand écran.
  await wr('.gw-slot[data-slot="glasses"]');
  await sleep(300);
  await closet.mark('emplacement des lunettes', { view: 'outfit', slotTitle: 'Lunettes', pieces: 2, origin: /Grand écran/, outside: '' });
  await capture('lunettes');
  await wr('[data-piece="sans-lunettes"]');
  await closet.mark('sans lunettes', { worn: /sans-lunettes/, outside: '' });
  await wr('[data-piece="origine"]');
  await closet.mark('grand écran remis', { worn: 'jersey-corail', outside: '' });
  // Les verres sont le second volet des lunettes, pas un emplacement à part.
  await wr('.gw-slot-head button[data-key="lens"]');
  await closet.mark('volet des verres', { slotTitle: 'Lunettes', origin: /Origine/, outside: '' });
  await wr('.gw-slot[data-slot="jersey"]');

  // Le personnage : Homme par défaut ; « Femme » le change, gardé dans le vestiaire, même tenue ; l'écran tient toujours.
  await closet.mark('personnage d’origine', { figure: 'm', figurePressed: 'm', outside: '' });
  await wr('.gw-switch[aria-label="Personnage"] button[data-key="f"]');
  await sleep(1500); // le modèle féminin se charge
  await closet.mark('personnage féminin', { figure: 'f', figurePressed: 'f', worn: 'jersey-corail', outside: '' });
  await capture('vestiaire-femme');
  // Les défis ont leur écran ; leur « Ta tenue » ramène au vestiaire.
  await closeOutfit();
  await press('dialog.progress-screen [data-p="challenges"]');
  await sleep(300);
  await closet.mark('écran des défis', { view: 'challenges', cards: 22, outside: '' });
  await press('dialog.closet-screen [data-c="tabOutfit"]');
  await sleep(500);
  await closet.mark('toujours féminin au retour', { view: 'outfit', figure: 'f', figurePressed: 'f' });

  // La course à pied : le garage change de sport, le vestiaire montre six emplacements et une tenue à part de celle du vélo.
  const pickSport = (sport) => page.evaluate((sport) => document.querySelector(`#garage-sport [data-sport="${sport}"]`)?.click(), sport);
  await closeOutfit();
  await closet.mark('retour avant la course', { open: false });
  // Fermé puis rouvert aussitôt : l'évènement « close » de la fermeture, en retard, ne referme pas l'écran rouvert.
  await openOutfit();
  await page.evaluate(() => {
    document.querySelector('dialog.wardrobe-screen [data-w="close"]').click();
    document.querySelector('dialog.progress-screen [data-p="outfit"]').click();
  });
  await sleep(1000);
  await closet.mark('rouvert aussitôt', { open: true, view: 'outfit', outside: '' });
  await closeOutfit();
  await pickSport('run');
  await openOutfit();
  await closet.mark('tenue de course', { open: true, view: 'outfit', slots: 6, slotTitle: 'Maillot', worn: 'jersey-corail', runWorn: '', figurePressed: 'f', outside: '' });
  await capture('tenue-course');
  await wr('.gw-slot[data-slot="helmet"]');
  await closet.mark('casquette', { slotTitle: 'Casquette', outside: '' });
  await wr('.gw-slot[data-slot="jersey"]');
  await wr('[data-piece="jersey-corail"]');
  await closet.mark('maillot de course porté', { runWorn: 'jersey-corail', worn: 'jersey-corail' });
  await wr('[data-piece="origine"]');
  await closet.mark('maillot de course retiré, celui du vélo reste', { runWorn: '', worn: 'jersey-corail' });
  await wr('[data-piece="jersey-corail"]');
  await closeOutfit();
  await closet.mark('retour avant le vélo', { open: false });
  await pickSport('bike');
  await openOutfit();
  await closet.mark('tenue du vélo retrouvée', { open: true, view: 'outfit', slots: 7, slotTitle: 'Maillot', worn: 'jersey-corail', runWorn: 'jersey-corail', outside: '' });
  // Le modèle de casque : les chronos tiennent en une case, qui s'ouvre puis se referme.
  await wr('.gw-slot[data-slot="helmet"]');
  await wr('.gw-slot-head button[data-key="helmetmodel"]');
  await closet.mark('modèles de casque', { pieces: 5, outside: '' });
  await wr('[data-piece="groupe-chrono"]');
  await closet.mark('les casques de chrono', { pieces: 4, outside: '' });
  await capture('casques-chrono');
  await wr('[data-piece="groupe-retour"]');
  await closet.mark('retour aux modèles', { pieces: 5, outside: '' });
  // Le second sous-menu : le vélo et ses dix emplacements.
  await wr('.gw-switch[aria-label="Partie"] button[data-key="bike"]');
  await sleep(300);
  await closet.mark('sous-menu du vélo', { slots: 10, outside: '' });
  await closeOutfit();

  // Le mur des défis : tous cachés, aucun défi réussi par ces sorties.
  await press('dialog.progress-screen [data-p="challenges"]');
  await sleep(300);
  const wall = await closet.mark('mur des défis', { view: 'challenges', cards: 22, done: 0, outside: '' });
  await press('dialog.closet-screen [data-defi="everest"]');
  const everest = await closet.mark('énigme choisie', { cards: 22, outside: '' });
  if (wall.detail && !/Plus haut/.test(everest.detail)) steps.fail(`détail du défi : « ${everest.detail} »`);
  await capture('defis');
  await press('dialog.closet-screen [data-c="back"]');
  await closet.mark('retour à la progression', { open: false });
  await press('dialog.progress-screen [data-p="back"]');
  await steps.mark('retour à l’accueil', { screen: false, riderOpen: false });
  if (inGarage) {
    await click('home-style-chip'); // le garage revient
    await until(() => page.evaluate(() => document.documentElement.dataset.home !== 'classic' && !!document.querySelector('.home').dataset.garage), 60_000);
  }

  // Une sortie : écrite au carnet au bout de 30 s comptées, ses points au récapitulatif.
  await installBannerMeasure();
  await watchBanner();
  await click('connect-sim');
  await until(() => page.evaluate(() => document.getElementById('state')?.textContent?.trim() === 'Connecté'), 10_000);
  await page.evaluate(() => (location.hash = '#sortie'));
  const ride = () => page.evaluate(() => document.getElementById('ride-toggle')?.textContent?.trim());
  await until(async () => (await ride()) === RIDE_STOP, 10_000);
  // Au premier enregistrement en route, le mont Royal est passé : le bandeau l'annonce sous le bloc central.
  await page.waitForFunction(() => window.__bannerSeen, null, { timeout: 180_000 });
  bannerSeen = await page.evaluate(() => window.__bannerSeen);
  await banner.mark('bandeau du défi en route', { banner: 'Mont Royal +50', inView: true, over: '', cut: '' });
  bannerSeen = null;
  await capture('bandeau');
  await until(() => page.evaluate(() => document.querySelector('#hud .hud-challenge').hidden), 15_000);
  await banner.mark('le bandeau s’efface seul', { banner: '' });
  await until(async () => (await count()) > 3, 10_000);
  await click('ride-toggle');
  await until(async () => (await ride()) === RIDE_START, 30_000);
  await page.waitForSelector('dialog.recap[open] [data-r="progress"]:not([hidden])', { state: 'attached', timeout: 60_000 });
  // La sortie a passé le mont Royal : l'écran du défi découvert est par-dessus le récapitulatif.
  await page.waitForSelector('dialog.discovery-screen[open]', { timeout: 30_000 });
  await sleep(400);
  await closet.mark('découverte d’un défi', { discovery: 'Mont Royal', discoveryOutside: '' });
  await capture('decouverte');
  await press('dialog.discovery-screen [data-d="wear"]');
  await closet.mark('récompense portée', { discovery: '', worn: /chaussettes-erable/ });
  await sleep(600);
  const end = await steps.mark('récapitulatif : les points de la sortie', {
    recap: true,
    points: /^\+\d/,
    drops: /^\+\d+ gouttes?$/,
    gains: (n) => n > 0,
    feats: (n) => n > 0,
    recapClipped: '',
    recapScroll: false,
    recapButtons: true,
    recapTitleOk: (ok) => ok !== false,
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
  await page.waitForSelector('#garage-menu:not([hidden])', { state: 'attached', timeout: 60_000 });
  await page.evaluate(() => (location.hash = '#accueil'));
  await sleep(500);
  await steps.mark('accueil après la sortie', { chipInView: true, chipClear: true, chip: (label) => label !== home.chip });

  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  const all = [steps, banner, closet];
  return { trace: { errors, steps: all.flatMap((s) => s.list) }, failures: all.flatMap((s) => s.failures) };
};
