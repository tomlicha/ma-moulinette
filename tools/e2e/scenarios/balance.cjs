'use strict';
// Équilibre gauche / droite (docs/design/equilibre.md) : le capteur de puissance simulé (manivelle gauche, 48 %) branché en
// plus du trainer simulé. Lien et fenêtre au garage ; il n'envoie pas l'équilibre, donc la question du côté (fenêtre et
// route) ; puis invite à étalonner avant de pédaler, zéro accepté,
// donnée « G / D » du HUD après quelques secondes de pédalage, puis capteur débranché : la donnée s'en va.
// Partout : fenêtre et carte dans l'écran, cibles de 44 px. Captures `.e2e/balance-<profil>-*.png`.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, goToView, activeProfile, Steps } = require('../lib.cjs');

const WORKOUT = { id: 'e2e-balance', name: 'Équilibre', updatedAt: 1, blocks: [{ type: 'steady', durationS: 300, power: 0.7 }] };

module.exports = async function balance({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const profile = activeProfile()?.name ?? 'desktop';
  const shot = (name) => screenshot(page, path.join(ROOT, '.e2e', `balance-${profile}-${name}.png`));
  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const text = (id) => page.evaluate((id) => document.getElementById(id)?.textContent?.trim() ?? null, id);
  const shown = (id) => page.evaluate((id) => !!document.getElementById(id)?.checkVisibility(), id);
  const waitFor = async (fn, ms = 8000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await fn()) return true;
      await sleep(200);
    }
    return false;
  };

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const el = (id) => document.getElementById(id);
      const t = (id) => el(id)?.textContent?.trim() ?? null;
      const inside = (e) => {
        if (!e?.checkVisibility()) return null;
        const b = e.getBoundingClientRect();
        return b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5;
      };
      const open = el('power-dialog')?.open ?? false;
      const scope = open ? el('power-dialog') : el('meter-card');
      const small = [...(scope?.querySelectorAll('button, select') ?? [])]
        .filter((e) => e.checkVisibility())
        .filter((e) => e.getBoundingClientRect().height < 43.5)
        .map((e) => e.id || e.textContent.trim());
      const column = document.querySelector('.hud-balance');
      return {
        label,
        row: el('power-row')?.checkVisibility() ? `${t('power-row-title')} · ${t('power-row-state')}` : null,
        dialogOpen: open,
        note: t('power-note'),
        side: el('power-side')?.value ?? null,
        card: el('meter-card')?.checkVisibility() ? t('meter-card-title') : null,
        cardInside: inside(el('meter-card')),
        small: small.join(', '),
        mode: document.querySelector('.hud')?.dataset.mode ?? null,
        balance: column?.checkVisibility() ? column.querySelector('.n').textContent : null,
        balanceInside: inside(column),
      };
    }, label),
  );

  await page.evaluate((w) => localStorage.setItem('mamoulinette.workouts', JSON.stringify([w])), WORKOUT);
  await page.reload();
  await sleep(1500);
  await goToView(page, 'appareils');
  await steps.mark('garage sans trainer', { row: null });
  await click('connect-sim');
  await waitFor(async () => (await text('state')) === 'Connecté');
  // Le capteur de puissance est chargé après le garage : on attend sa ligne.
  await waitFor(() => shown('power-row'), 30_000);
  await steps.mark('invite sur l’affiche du trainer', { row: /^Ajouter un capteur de puissance/ });
  await shot('garage');
  await click('power-row');
  await sleep(300);
  await click('connect-power-sim');
  await waitFor(async () => /dis ce qu’il mesure/.test((await text('power-note')) ?? ''));
  await steps.mark('capteur de puissance simulé branché', { dialogOpen: true, side: 'auto', note: /dis ce qu’il mesure/, small: '' });
  await shot('fenetre');
  await page.evaluate(() => document.querySelector('#power-dialog [data-close]').click());
  await sleep(200);
  await steps.mark('ligne du trainer', { dialogOpen: false, row: 'Capteur de puissance · Dis quelle jambe il mesure' });

  // Sur la route, avant le premier coup de pédale du capteur : le côté d'abord, puis l'invite à étalonner.
  await goToView(page, 'sortie');
  await waitFor(() => shown('meter-card'), 20_000);
  await steps.mark('question du côté', { card: 'Quelle jambe mesure ton capteur ?', cardInside: true, small: '' });
  await shot('cote');
  await page.evaluate(() => document.querySelector('#meter-card [data-side="left"]').click());
  await sleep(300);
  await steps.mark('invite à étalonner', { card: 'Étalonne ton capteur de puissance', cardInside: true, small: '' });
  await shot('invite');
  await click('meter-zero-go');
  await waitFor(async () => (await text('meter-card-title')) === 'Capteur étalonné');
  await steps.mark('capteur étalonné', { card: 'Capteur étalonné', cardInside: true });

  // Le capteur se met à pédaler : la carte s'efface, puis l'équilibre arrive dans le HUD.
  await waitFor(async () => /\d/.test((await page.evaluate(() => document.querySelector('.hud-balance .n')?.textContent)) ?? ''), 60_000);
  await steps.mark('équilibre affiché', { card: null, balance: /^(4[5-9]|50)\/5\d$/, balanceInside: true });
  await shot('hud');

  // En séance programmée aussi : la donnée reste.
  await page.evaluate(() => document.querySelector('[data-wo="lib:e2e-balance"]')?.click());
  await sleep(300);
  await click('wo-start');
  await goToView(page, 'sortie');
  await waitFor(async () => (await page.evaluate(() => document.querySelector('.hud')?.dataset.mode)) === 'workout', 30_000);
  // La valeur s'efface après 5 s sans mesure, et la CI peut figer la page plus longtemps (3D sans carte graphique) : on
  // attend qu'elle soit là, au lieu de la lire à un instant fixe. Si elle ne revient pas, l'étape échoue.
  await sleep(2000);
  await waitFor(async () => /\d/.test((await page.evaluate(() => document.querySelector('.hud-balance .n')?.textContent)) ?? ''), 60_000);
  await steps.mark('équilibre en séance', { mode: 'workout', balance: /^(4[5-9]|50)\/5\d$/, balanceInside: true });
  await shot('seance');

  await goToView(page, 'appareils');
  await click('power-row');
  await sleep(300);
  await click('disconnect-power');
  await sleep(300);
  await page.evaluate(() => document.querySelector('#power-dialog [data-close]').click());
  await goToView(page, 'sortie');
  await sleep(500);
  await steps.mark('capteur débranché', { balance: null, card: null });

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list }, failures };
};
