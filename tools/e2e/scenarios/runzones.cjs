'use strict';
// Zones de course (docs/design/zones-cardiaques.md) : dans la fiche du coureur au garage (onglet Course), l'allure au
// seuil (pas et saisie, zones recalculées) et les zones cardiaques de course (échelle désordonnée refusée, saisie
// abandonnée à la fermeture), sans bouton « Enregistrer » ; les zones cardiaques de vélo, à part, dans l'onglet Vélo ; puis la fenêtre « Zones de course » de l'ancien menu, qui
// montre les mêmes valeurs. Tout est gardé après un rechargement et tient sur l'écran de chaque appareil sans défiler.
// Sans scène 3D (garage « failed »), seule la fenêtre existe.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

module.exports = async function runzones({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const profile = activeProfile()?.name ?? 'desktop';
  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const panel = document.getElementById('garage-rider');
      const dialog = document.getElementById('run-zones');
      const inPanel = panel.hasAttribute('data-open');
      const root = inPanel ? panel : dialog;
      const frame = inPanel ? panel : dialog?.querySelector('form');
      const scroller = inPanel ? document.getElementById('garage-rider-body') : frame;
      const box = frame?.getBoundingClientRect();
      return {
        label,
        where: inPanel ? 'garage' : dialog?.open ? 'fenêtre' : '',
        pace: root?.querySelector('[data-r="pace"]')?.value ?? null,
        threshold: root?.querySelector('[data-r="paceZones"] li:nth-child(4) b')?.textContent ?? null,
        heart: [...(root?.querySelectorAll('[data-r="heart"] input') ?? [])].map((i) => i.value).join(','),
        bikeHeart: [...(panel.querySelectorAll('[data-r="bikeHeart"] input') ?? [])].map((i) => i.value).join(','),
        last: root?.querySelector('[data-r="heart"] li:last-child')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
        error: root?.querySelector('[data-r="error"]')?.textContent ?? null,
        saveOff: dialog?.querySelector('[data-r="save"]')?.disabled ?? null,
        fits: !box || (box.top >= -1 && box.bottom <= innerHeight + 1 && box.right <= innerWidth + 1 && scroller.scrollHeight <= scroller.clientHeight + 1),
      };
    }, label),
  );
  const garageReady = async () => {
    await page.waitForFunction(() => !!document.querySelector('[data-view="accueil"] .home')?.dataset.garage, null, { timeout: 60_000 });
    return page.evaluate(() => document.querySelector('.home').dataset.garage === 'ready');
  };
  /** La pastille du coureur ouvre la progression ; la fiche y a son bouton. */
  const openSheet = async () => {
    await page.evaluate(() => document.getElementById('home-rider-open')?.click());
    await page.waitForSelector('dialog.progress-screen[open]', { timeout: 30_000 });
    await page.evaluate(() => document.querySelector('dialog.progress-screen [data-p="rider"]')?.click());
  };
  const openPanel = async () => {
    await openSheet();
    await page.waitForFunction(() => {
      const p = document.getElementById('garage-rider');
      return p.hasAttribute('data-open') && p.getBoundingClientRect().right <= innerWidth + 1 && p.getAnimations().length === 0;
    }, null, { timeout: 30_000 });
    await page.locator('#garage-rider [data-sport="run"]').click();
    await sleep(300);
  };
  const openDialog = async () => {
    await openSheet();
    await page.waitForSelector('#rider-dialog[open]', { timeout: 30_000 });
    await page.evaluate(() => document.getElementById('rider-run-zones')?.click());
    await page.waitForSelector('#run-zones[open]', { timeout: 20_000 });
  };
  const heart = async (root, values) => {
    const inputs = page.locator(`${root} [data-r="heart"] input`);
    for (let i = 0; i < values.length; i++) await inputs.nth(i).fill(values[i]);
  };
  const reload = async () => {
    await page.reload({ waitUntil: 'load', timeout: 30_000 });
    await sleep(1500);
  };

  await sleep(1500);
  const inGarage = await garageReady();
  console.log(`  zones de course : ${inGarage ? 'fiche au garage, puis fenêtre' : 'fenêtre seule (sans scène)'}`);
  if (inGarage) {
    await openPanel();
    await steps.mark('onglet Course par défaut', { where: 'garage', pace: '5:00', heart: ',,,', fits: true });
    await page.click('#garage-rider [data-step="pace"][data-dir="1"]');
    await steps.mark('seuil plus rapide de 5 s', { pace: '4:55', threshold: /^5:10 – 4:49$/ });
    await page.fill('#garage-rider [data-r="pace"]', '4:30');
    await page.press('#garage-rider [data-r="pace"]', 'Tab');
    await steps.mark('seuil saisi', { pace: '4:30' });
    await heart('#garage-rider', ['150', '140', '170', '182']);
    await steps.mark('plafonds désordonnés : refusés', { error: /de plus en plus haut/, fits: true });
    await heart('#garage-rider', ['142', '156', '170', '182']);
    await steps.mark('plafonds corrects', { error: '', last: 'Z5183 bpm et plus', fits: true });
    await screenshot(page, path.join(ROOT, '.e2e', `runzones-${profile}.png`));
    // Une saisie à moitié faite est abandonnée à la fermeture.
    await heart('#garage-rider', ['142', '1']);
    await page.keyboard.press('Escape');
    await sleep(500);
    await openPanel();
    await steps.mark('saisie abandonnée', { heart: '142,156,170,182', error: '' });

    // L'onglet Vélo a ses propres zones cardiaques, à côté de la puissance.
    await page.locator('#garage-rider [data-sport="bike"]').click();
    await steps.mark('onglet Vélo : cardio à part', { bikeHeart: ',,,', fits: true });
    const bikeInputs = page.locator('#garage-rider [data-r="bikeHeart"] input');
    for (const [i, v] of ['130', '145', '160', '175'].entries()) await bikeInputs.nth(i).fill(v);
    await steps.mark('cardio vélo saisi, la course inchangée', { bikeHeart: '130,145,160,175', heart: '142,156,170,182' });
    await screenshot(page, path.join(ROOT, '.e2e', `runzones-velo-${profile}.png`));

    await reload();
    await garageReady();
    await openPanel();
    await steps.mark('gardées après rechargement', { where: 'garage', pace: '4:30', heart: '142,156,170,182', fits: true });
    await page.locator('#garage-rider [data-sport="bike"]').click();
    await steps.mark('cardio vélo gardé', { bikeHeart: '130,145,160,175' });
    await page.keyboard.press('Escape');
    await sleep(500);
    // La fenêtre reste, en ancien menu.
    await page.evaluate(() => document.getElementById('home-style-chip').click());
    await page.waitForFunction(() => document.documentElement.dataset.home === 'classic', null, { timeout: 20_000 });
    await openDialog();
    await steps.mark('ancien menu : la fenêtre montre les mêmes', { where: 'fenêtre', pace: '4:30', heart: '142,156,170,182', saveOff: false, fits: true });
  } else {
    await openDialog();
    await steps.mark('écran par défaut', { where: 'fenêtre', pace: '5:00', heart: ',,,', saveOff: false, fits: true });
    await page.fill('#run-zones [data-r="pace"]', '4:30');
    await page.press('#run-zones [data-r="pace"]', 'Tab');
    await heart('#run-zones', ['142', '156', '170', '182']);
  }

  await page.click('#run-zones [data-step="-1"]');
  await steps.mark('fenêtre : seuil plus rapide de 5 s', { pace: '4:25' });
  await heart('#run-zones', ['150', '140', '170', '182']);
  await steps.mark('fenêtre : plafonds désordonnés refusés', { saveOff: true, error: /de plus en plus haut/, fits: true });
  await heart('#run-zones', ['145', '156', '170', '182']);
  await steps.mark('fenêtre : plafonds corrects', { saveOff: false, error: '', last: 'Z5183 bpm et plus' });
  await page.click('#run-zones [data-r="save"]');
  await reload();
  await openDialog();
  await steps.mark('fenêtre : gardées après rechargement', { pace: '4:25', heart: '145,156,170,182', fits: true });
  await page.click('#run-zones [data-r="close"]');

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list }, failures };
};
