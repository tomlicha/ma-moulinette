'use strict';
// Zones de course (docs/design/zones-cardiaques.md) : depuis la fiche du coureur, l'écran règle l'allure au seuil (pas et
// saisie, zones d'allure recalculées) et les zones cardiaques de course (refus d'une échelle désordonnée), garde le tout
// après un rechargement, et tient sur l'écran de chaque appareil sans défiler.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

module.exports = async function runzones({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const profile = activeProfile()?.name ?? 'desktop';
  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const d = document.getElementById('run-zones');
      const form = d?.querySelector('form');
      const box = form?.getBoundingClientRect();
      return {
        label,
        open: d?.open ?? false,
        pace: d?.querySelector('[data-r="pace"]')?.value ?? null,
        threshold: d?.querySelector('[data-r="paceZones"] li:nth-child(4) b')?.textContent ?? null,
        heart: [...(d?.querySelectorAll('[data-r="heart"] input') ?? [])].map((i) => i.value).join(','),
        last: d?.querySelector('[data-r="heart"] li:last-child')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
        error: d?.querySelector('[data-r="error"]')?.textContent ?? null,
        saveOff: d?.querySelector('[data-r="save"]')?.disabled ?? null,
        fits: !box || (box.top >= 0 && box.bottom <= innerHeight + 1 && box.right <= innerWidth + 1 && form.scrollHeight <= form.clientHeight + 1),
      };
    }, label),
  );
  const open = async () => {
    // La pastille du coureur ouvre la progression ; la fiche y a son bouton.
    await page.evaluate(() => document.getElementById('home-rider-open')?.click());
    await page.waitForSelector('dialog.progress-screen[open]', { timeout: 30_000 });
    await page.evaluate(() => document.querySelector('dialog.progress-screen [data-p="rider"]')?.click());
    await sleep(300);
    await page.evaluate(() => document.getElementById('rider-run-zones')?.click());
    await page.waitForSelector('#run-zones[open]', { timeout: 20_000 });
  };
  const click = (selector) => page.click(`#run-zones ${selector}`);
  const heart = async (values) => {
    const inputs = page.locator('#run-zones [data-r="heart"] input');
    for (let i = 0; i < values.length; i++) await inputs.nth(i).fill(values[i]);
  };

  await sleep(1500);
  await open();
  await steps.mark('écran par défaut', { open: true, pace: '5:00', heart: ',,,', saveOff: false, fits: true });
  await click('[data-step="-1"]');
  await steps.mark('seuil plus rapide de 5 s', { pace: '4:55', threshold: /^5:10 – 4:49$/ });
  await page.fill('#run-zones [data-r="pace"]', '4:30');
  await page.press('#run-zones [data-r="pace"]', 'Tab');
  await steps.mark('seuil saisi', { pace: '4:30' });
  await heart(['150', '140', '170', '182']);
  await steps.mark('plafonds désordonnés : refusés', { saveOff: true, error: /de plus en plus haut/, fits: true });
  await heart(['142', '156', '170', '182']);
  await steps.mark('plafonds corrects', { saveOff: false, error: '', last: 'Z5183 bpm et plus' });
  await screenshot(page, path.join(ROOT, '.e2e', `runzones-${profile}.png`));
  await click('[data-r="save"]');

  await page.reload({ waitUntil: 'load', timeout: 30_000 });
  await sleep(1500);
  await open();
  await steps.mark('gardées après rechargement', { pace: '4:30', heart: '142,156,170,182', fits: true });
  await click('[data-r="close"]');

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { errors, steps: steps.list }, failures };
};
