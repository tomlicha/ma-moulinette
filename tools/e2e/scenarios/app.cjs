'use strict';
// Parcours de l'application avec le trainer simulé : connexion, sortie libre, ERG manuel, séance (intensité, pause, palier
// suivant, ERG relâché puis repris), arrêt, perte du trainer en pleine sortie et reprise, récapitulatif.
const { openPage, sleep, Steps, waitForRender } = require('../lib.cjs');

const ERG_ON = "Désengager l'ERG";
const ERG_OFF = "Engager l'ERG";
const RIDE_START = 'Démarrer la sortie';
const RIDE_STOP = 'Arrêter la sortie';

module.exports = async function app({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 }, fullRender: true }, url);
  await sleep(1500);

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const closeRecap = () => page.evaluate(() => document.querySelector('#recap')?.close?.());
  const text = (id) => page.evaluate((id) => document.getElementById(id)?.textContent?.trim() ?? null, id);
  /** Attend que le texte d'un élément corresponde (les reconnexions du trainer simulé prennent un temps variable). */
  async function waitText(id, want, ms = 8000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if ((await text(id)) === want) return;
      await sleep(100);
    }
  }

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const t = (id) => document.getElementById(id)?.textContent?.trim() ?? null;
      const h = (id) => document.getElementById(id)?.hidden ?? null;
      const d = (id) => document.getElementById(id)?.dataset?.s ?? null;
      const blocked = (id) => {
        const e = document.getElementById(id);
        return e?.getAttribute('aria-disabled') ?? (e?.disabled ? 'disabled' : null);
      };
      return {
        label,
        state: t('state'),
        stateS: d('state'),
        ride: t('ride-toggle'),
        rideBlocked: blocked('ride-toggle'),
        erg: t('erg-send'),
        ergBlocked: blocked('erg-send'),
        woName: t('wo-name'),
        woStartHidden: h('wo-start'),
        woPause: t('wo-pause'),
        woIntensity: t('wo-intensity'),
        // La vitesse de la séance, dans sa colonne, telle qu'on la voit (null : pas affichée).
        woSpeed: (() => {
          const e = document.querySelector('#hud .hud-speed .n');
          return e?.getClientRects().length ? e.textContent.trim() : null;
        })(),
        // La cible : à côté de la puissance, sans toucher la zone ni sortir du bloc, même avec des valeurs à rallonge.
        woGoalPlace: (() => {
          const q = (s) => document.querySelector(`#hud ${s}`);
          if (!q('.hud-goal')?.getClientRects().length) return null;
          const nodes = [q('[data-h="power"]'), q('[data-h="target"]')];
          const before = nodes.map((n) => n.textContent);
          // Mesuré dans le même tour : le HUD n'a pas le temps de réécrire.
          nodes[0].textContent = '1888';
          // Une plage, la plus longue des cibles : le HUD la marque « long » (hud.ts).
          const long = nodes[1].classList.contains('long');
          nodes[1].textContent = '150–170';
          nodes[1].classList.add('long');
          const [goal, unit, tags, panel] = ['.hud-goal', '[data-h="powerUnit"]', '.hud-tags', '.hud-center'].map((s) => q(s).getBoundingClientRect());
          const inside = ['.hud-sub', '.hud-wo-line', '[data-h="range"]', '.hud-metrics'].every((s) => q(s).getBoundingClientRect().right <= panel.right + 1);
          const tagRects = [...q('.hud-tags').children].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
          const onTags = tagRects.some((t) => t.left < goal.right - 1 && t.right > goal.left + 1 && t.top < goal.bottom - 1 && t.bottom > goal.top + 1);
          nodes.forEach((e, i) => (e.textContent = before[i]));
          nodes[1].classList.toggle('long', long);
          const wrong = [
            goal.left < unit.right - 1 && 'sur la puissance',
            onTags && 'sur la zone',
            (goal.right > panel.right || tags.right > panel.right + 1) && 'hors du bloc',
            !inside && 'détails ou colonnes hors du bloc',
          ].filter(Boolean);
          return wrong.length ? wrong.join(', ') : 'à côté de la puissance';
        })(),
        // Le repère de la barre de zones : au milieu de la bande (la cible) sous 3 W d'écart.
        woMark: (() => {
          const q = (s) => document.querySelector(`#hud ${s}`);
          const [mark, band, delta] = [q('.hud-zbar .mark'), q('.hud-zbar .band'), q('[data-h="delta"]')];
          if (!band?.getClientRects().length) return null;
          const gap = Number(delta.textContent.replace('−', '-'));
          if (!(Math.abs(gap) < 3)) return 'suit la puissance';
          const center = parseFloat(band.style.left) + parseFloat(band.style.width) / 2;
          return Math.abs(parseFloat(mark.style.left) - center) < 0.01 ? 'calé sur la cible' : `à côté de la cible (écart ${gap} W)`;
        })(),
        rideQuickHidden: h('ride-quick'),
        massReadOnly: document.getElementById('mass')?.readOnly,
        caps: t('caps'),
        exportFit: t('export-fit'),
        exportFitBlocked: blocked('export-fit'),
        exportStravaHidden: h('export-strava'),
        // La puissance moyenne de la séance, sous les chiffres, et sa place : dans le bloc central, sous un message de séance.
        woAverage: (() => {
          const e = document.querySelector('#hud .hud-wo-avg');
          return e?.getClientRects().length ? e.textContent.trim() : null;
        })(),
        woAveragePlace: (() => {
          const q = (s) => document.querySelector(`#hud ${s}`);
          const avg = q('.hud-wo-avg');
          if (!avg?.getClientRects().length) return null;
          const message = q('[data-h="message"]');
          const [wasHidden, text] = [message.hidden, message.textContent];
          message.hidden = false;
          message.textContent = 'Message';
          const [a, n, panel, m] = [avg, q('[data-h="power"]'), q('.hud-center'), message].map((e) => e.getBoundingClientRect());
          message.hidden = wasHidden;
          message.textContent = text;
          const wrong = [
            a.top < n.bottom - 6 && 'sur les chiffres',
            (a.bottom > panel.bottom || a.left < panel.left) && 'hors du bloc',
            m.top < panel.bottom - 1 && m.left < panel.right && m.right > panel.left && 'recouverte par le message',
          ].filter(Boolean);
          return wrong.length ? wrong.join(', ') : 'sous les chiffres';
        })(),
        route: document.getElementById('hud')?.innerText?.replace(/\s+/g, ' ').slice(0, 200) ?? null,
        // L'accueil : parcours retenu, vignettes des parcours, bouton « Rouler » (sans son fond animé).
        homeTitle: t('home-title'),
        home: (() => {
          const copy = document.querySelector('[data-view="accueil"]')?.cloneNode(true);
          copy?.querySelector('#home-scenes')?.remove();
          return (copy?.innerHTML ?? '').replace(/\s+/g, ' ');
        })(),
        // La séance choisie, sur l'accueil : liste, détail, ligne « Ta sortie ».
        homeWorkout: JSON.stringify({
          list: document.getElementById('home-wo-list')?.innerText,
          trip: document.getElementById('home-trip-workout')?.textContent,
          startBlocked: document.querySelector('.wo-start')?.getAttribute('aria-disabled') ?? null,
        }),
        devices: (() => {
          // L'écran Appareils en entier (affiches, boutons).
          const copy = document.querySelector('[data-view="appareils"]')?.cloneNode(true);
          return (copy?.innerHTML ?? '').replace(/\s+/g, ' ');
        })(),
      };
    }, label),
  );

  await steps.mark('chargé', { state: 'Non connecté', ride: RIDE_START, erg: ERG_OFF });
  await click('connect-sim');
  await waitText('state', 'Connecté');
  await steps.mark('trainer simulé connecté', { state: 'Connecté', stateS: 'connected' });

  // Une séance se choisit sur l'accueil. On y reste : sur l'écran Sortie, le premier coup de pédale démarrerait tout seul la
  // sortie (ou la séance) et se disputerait avec nos clics. On ne rejoint la Sortie qu'une fois la sortie lancée : c'est là que
  // s'ouvre le récapitulatif.
  await page.evaluate(() => {
    document.querySelector('[data-wo="sample:sweet-spot"]').click();
  });
  await sleep(300);
  await steps.mark('séance choisie', { woName: /sweet spot/i });

  // Les parcours sont des vignettes sous le monde : on en choisit un autre, puis on revient au premier.
  const firstTitle = steps.last.homeTitle;
  await page.evaluate(() => document.querySelectorAll('.course-thumb')[1]?.click());
  await sleep(200);
  await steps.mark('autre parcours choisi', (s) => (s.homeTitle !== firstTitle ? undefined : 'le titre de l’accueil n’a pas changé'));
  await page.evaluate(() => document.querySelectorAll('.course-thumb')[0]?.click());
  await sleep(200);
  await steps.mark('parcours rétabli', { homeTitle: firstTitle });

  await click('ride-toggle');
  await sleep(2500);
  await steps.mark('sortie libre démarrée', { ride: RIDE_STOP, massReadOnly: true });

  // ERG manuel pendant une sortie libre, puis relâché.
  await page.evaluate(() => {
    const e = document.getElementById('erg');
    if (e) {
      e.value = '150';
      e.dispatchEvent(new Event('change'));
    }
  });
  await click('erg-send');
  await sleep(600);
  await steps.mark('ERG engagé', { erg: ERG_ON });
  await click('erg-send');
  await sleep(600);
  await steps.mark('ERG désengagé', { erg: ERG_OFF });

  await click('ride-toggle');
  await sleep(800);
  await steps.mark('sortie arrêtée', { ride: RIDE_START, massReadOnly: false, exportFit: /^Exporter FIT \(\d+ s\)$/ });
  await closeRecap(); // le récapitulatif s'ouvre

  await click('wo-start');
  await sleep(2500);
  await steps.mark('séance démarrée', { ride: RIDE_STOP, woStartHidden: true, rideQuickHidden: false, woIntensity: '100 %', erg: ERG_ON });
  await click('wo-harder');
  await click('wo-harder');
  await steps.mark('séance +2 %', { woIntensity: '102 %' });
  await click('wo-easier');
  await steps.mark('séance -1 %', { woIntensity: '101 %' });
  // Raccourcis clavier, sur l'écran Sortie (la sortie y est déjà lancée) : + + - → +1 % net, Espace pause puis reprise.
  await page.evaluate(() => (location.hash = '#sortie'));
  await sleep(500);
  for (const key of ['+', '+', '-']) await page.keyboard.press(key);
  await sleep(200);
  await steps.mark('clavier + + -', { woIntensity: '102 %', woSpeed: /^(\d+,\d|–)$/, woGoalPlace: 'à côté de la puissance', woAverage: /^moy\. \d+ W$/, woAveragePlace: 'sous les chiffres', woMark: /^(calé sur la cible|suit la puissance)$/ });
  await page.keyboard.press('Space');
  await sleep(300);
  await steps.mark('clavier Espace : pause', { woPause: 'Reprendre' });
  await page.keyboard.press('Space');
  await sleep(300);
  await steps.mark('clavier Espace : reprise', { woPause: 'Pause' });
  await page.evaluate(() => (location.hash = '#accueil'));
  await sleep(300);
  await click('wo-pause');
  await sleep(500);
  await steps.mark('séance en pause', { woPause: 'Reprendre' });
  await click('wo-pause');
  await click('wo-skip');
  await sleep(800);
  await steps.mark('bloc suivant', { woPause: 'Pause' });
  await click('erg-send'); // désengage l'ERG pris par la séance
  await sleep(600);
  await steps.mark('ERG relâché pendant la séance', { erg: ERG_OFF });
  await click('erg-send'); // le réengage
  await sleep(800);
  await steps.mark('ERG réengagé pendant la séance', { erg: ERG_ON });
  await click('wo-stop');
  await sleep(800);
  await steps.mark('séance arrêtée', { rideQuickHidden: true, erg: ERG_OFF, ride: RIDE_STOP });
  await page.evaluate(() => (location.hash = '#sortie'));
  await sleep(300);
  await click('ride-toggle');
  await sleep(500);
  await steps.mark('sortie de la séance arrêtée', { ride: RIDE_START });
  await closeRecap();

  // Déconnexion du trainer : l'état change, rien ne plante.
  await click('disconnect');
  await sleep(800);
  await steps.mark('trainer déconnecté', { state: 'Non connecté' });

  // Sortie en pause faute de trainer, puis reprise à la reconnexion.
  await click('connect-sim');
  await waitText('state', 'Connecté');
  await click('ride-toggle');
  await sleep(2500);
  await steps.mark('2e sortie démarrée', { ride: RIDE_STOP });
  await click('disconnect');
  await sleep(800);
  await steps.mark('trainer perdu en sortie', { state: 'Non connecté', ride: RIDE_STOP });
  await click('connect-sim');
  await waitText('state', 'Connecté');
  await sleep(500);
  await steps.mark('trainer revenu, sortie reprise', { state: 'Connecté', ride: RIDE_STOP });
  await sleep(1500);
  await steps.mark('sortie reprise, 1,5 s plus tard', { state: 'Connecté', ride: RIDE_STOP });

  // En pédalant, le bassin du cycliste se balance sur la selle ; en roue libre, il se remet d'aplomb. Vérifié ici : la vue
  // 3D s'y redessine à chaque image (`fullRender`), et l'ampleur n'avance que d'un pas par image. La vue ne dessine que sur
  // l'écran de sortie : on y va, car un récapitulatif arrivé tard peut avoir ramené à l'accueil. Sans délai court ni
  // `goToView` : la préparation de la vue peut figer la page plus de 15 s sur un poste lent.
  await page.evaluate(() => (location.hash = '#sortie'));
  await waitForRender(page);
  /** Ce que la page montrait quand l'attente a échoué : de quoi lire un échec dans le journal de la CI. */
  const seen = () => page.evaluate(() => `data-sway=${document.querySelector('canvas[data-sway]')?.dataset.sway ?? 'absent'}, écran ${location.hash}`);
  const swayIs = (rocking) =>
    page
      .waitForFunction((rocking) => {
        const v = Number(document.querySelector('canvas[data-sway]')?.dataset.sway);
        return rocking ? v >= 0.5 : v === 0;
      }, rocking, { timeout: 180_000 })
      .then(() => true, () => false);
  const stopPedalling = (still) => page.evaluate((still) => void (window.__moulinetteStill = still), still);
  const rocking = await swayIs(true);
  const why = rocking ? '' : await seen();
  await steps.mark('en pédalant, le bassin se balance', () => (rocking ? undefined : `data-sway reste sous 0,5 (${why})`));
  // Un pic de puissance (ERG à 600 W, bien au-delà de 140 % de la FTP) : le cycliste se met en danseuse, puis se rassoit.
  const standingIs = (up) =>
    page
      .waitForFunction((up) => Number(document.querySelector('canvas[data-standing]')?.dataset.standing) === (up ? 1 : 0), up, { timeout: 180_000 })
      .then(() => true, () => false);
  await page.evaluate(() => {
    const e = document.getElementById('erg');
    e.value = '600';
    e.dispatchEvent(new Event('change'));
  });
  await click('erg-send');
  const stood = await standingIs(true);
  await steps.mark('sur un sprint, le cycliste est en danseuse', () => (stood ? undefined : 'data-standing n’atteint pas 1'));
  await click('erg-send'); // relâche l'ERG : la puissance retombe
  const sat = await standingIs(false);
  await steps.mark('le sprint fini, il se rassoit', () => (sat ? undefined : 'data-standing ne revient pas à 0'));
  await stopPedalling(true);
  const level = await swayIs(false);
  await steps.mark('en roue libre, le bassin est d’aplomb', () => (level ? undefined : 'data-sway ne revient pas à 0'));
  await stopPedalling(false);
  await click('ride-toggle');
  await sleep(600);
  await steps.mark('2e sortie arrêtée', { ride: RIDE_START });
  await closeRecap();

  // Sur un poste lent, la vue 3D peut finir de se construire après les gestes : attendre qu'elle se soit annoncée (ou qu'elle
  // ait renoncé) avant de lire le journal. Le délai dépassé, la vérification ci-dessous le signale. Sans carte graphique, la
  // construction dépasse parfois 120 s sur iPad, et le scénario n'attend plus rien d'autre qui lui laisse ce temps.
  await page
    .waitForFunction(() => /rendu 3D : (WebGPU|WebGL2) · qualité |rendu 3D indisponible/.test(document.getElementById('log')?.textContent ?? ''), null, { timeout: 300_000 })
    .catch(() => {});

  // Le journal : heures retirées ; ce qui doit y être, et ce qui ne doit pas y être.
  const raw = await page.evaluate(() => document.getElementById('log')?.textContent ?? '');
  const log = raw
    .split('\n')
    .filter(Boolean)
    .map((l) => l.replace(/^\d\d:\d\d:\d\d\s+/, ''));
  for (const re of [
    // La vue 3D s'est construite, shaders du relief compris (normales lisses près, facettes au loin) : un shader qui ne
    // compile pas sur un moteur laisserait « rendu 3D indisponible » ou une erreur de la page.
    /^rendu 3D : (WebGPU|WebGL2) · qualité /,
    /^trainer : connected/,
    /^sortie virtuelle démarrée \(\d+ kg\)/,
    /^séance démarrée : /,
    /^séance : ERG engagé à \d+ W/,
    /^ERG désengagé : la séance continue sans imposer de consigne/,
    /^ERG réengagé : la séance reprend sa consigne/,
    /^trainer perdu : sortie en pause/,
    /^trainer reconnecté : sortie reprise/,
    /^récapitulatif : \d+ s/,
  ]) {
    if (!log.some((l) => re.test(l))) steps.fail(`journal : aucune ligne ne correspond à ${re}`);
  }
  const bad = log.filter((l) => /échec|impossible|non envoyée|illisible|refusé|rendu 3D indisponible/i.test(l) && !/^écran allumé/.test(l));
  if (bad.length) steps.fail(`journal : lignes d'échec : ${bad.join(' | ')}`);
  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);

  return { trace: { errors, steps: steps.list, log }, failures: steps.failures };
};
