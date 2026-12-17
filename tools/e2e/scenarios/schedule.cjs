'use strict';
// Séances planifiées et archive (docs/design/seances.md) : une bibliothèque datée autour d'aujourd'hui est posée dans le
// navigateur. On vérifie les groupes de l'écran Séances (en retard, du jour, 7 prochains jours, pas au-delà), la date sous le
// titre, l'archive et ses filtres, « Remettre à faire », la liste de l'accueil, et que tout tient sur l'écran de l'appareil.
const path = require('node:path');
const { ROOT, openPage, sleep, Steps, screenshot, activeProfile } = require('../lib.cjs');

const p2 = (n) => String(n).padStart(2, '0');
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
const planned = (id, offset, progress) => ({
  id, name: id, updatedAt: 1, blocks: [{ type: 'steady', durationS: 1800, power: 0.7 }],
  source: { provider: 'intervals', externalId: id, scheduledAt: day(offset) }, ...(progress ? { progress } : {}),
});
const LIBRARY = [
  planned('retard', -2), planned('jour', 0), planned('bientot', 3), planned('loin', 12),
  planned('faite', -1, { doneOn: day(-1) }), planned('manquee', -10),
  { id: 'amoi', name: 'amoi', updatedAt: 2, blocks: [{ type: 'steady', durationS: 600, power: 0.6 }] },
];

module.exports = async function schedule({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  await page.evaluate((library) => localStorage.setItem('mamoulinette.workouts', JSON.stringify(library)), LIBRARY);
  await page.reload();
  await page.waitForSelector('[data-wo^="lib:"]', { state: 'attached', timeout: 30_000 }); // la bibliothèque est lue : l'accueil la liste
  await page.evaluate(() => (location.hash = '#seances'));
  // L'écran Séances range les séances en groupes : sur un runner chargé, un délai fixe mesurait des groupes encore vides.
  await page.waitForSelector('#lib-agenda [data-key^="lib:"]', { state: 'attached', timeout: 30_000 });
  await sleep(300);

  const click = async (sel) => {
    const loc = page.locator(sel).first();
    if (await loc.count()) await loc.evaluate((e) => e.click());
    await sleep(250);
  };
  const snapshot = (label) =>
    page.evaluate((label) => {
      const keys = (sel) => [...document.querySelectorAll(`${sel} [data-key^="lib:"]`)].map((e) => e.dataset.key.slice(4)).join(',');
      const badge = document.getElementById('ed-plan');
      const open = document.getElementById('lib-archive-open');
      const r = open?.getBoundingClientRect();
      return {
        label,
        agenda: keys('#lib-agenda'),
        mine: keys('#lib-list'),
        archive: keys('#lib-archive'),
        mode: document.querySelector('.sea-lib')?.dataset.mode ?? null,
        count: document.getElementById('lib-archive-count')?.textContent ?? null,
        ride: document.getElementById('ed-ride-label')?.textContent ?? null,
        sub: document.getElementById('ed-sub')?.textContent ?? null,
        badge: badge && !badge.hidden ? badge.textContent : '',
        restore: document.getElementById('ed-restore')?.hidden === false,
        archiveButton: r ? Math.round(r.height) : 0,
        overflowX: document.documentElement.scrollWidth > innerWidth + 1,
        home: [...document.querySelectorAll('[data-wo^="lib:"]')].map((e) => e.dataset.wo.slice(4)).join(','),
        homeLine: document.querySelector('[data-wo="lib:jour"] .wo-line')?.textContent ?? null,
      };
    }, label);
  const s = new Steps(snapshot);
  const capture = (name) => screenshot(page, path.join(ROOT, '.e2e', `schedule-${activeProfile()?.name ?? 'defaut'}-${name}.png`));

  try {
    await s.mark('séances à faire', {
      agenda: 'retard,jour,bientot', mine: 'amoi', mode: 'todo', count: '2 séances', overflowX: false,
      // La séance du jour est ouverte d'emblée.
      badge: /Prévue aujourd’hui/, sub: /^Prévue aujourd’hui/, ride: 'Rouler',
    });
    // Le bouton de l'archive se touche au doigt (tiroir du téléphone compris).
    const phone = ['pixel9', 'iphone13'].includes(activeProfile()?.name);
    if (phone) await click('#lib-open');
    await sleep(350);
    await s.mark('bouton de l’archive', { archiveButton: (h) => h >= 36 });
    await capture('a-faire');

    await click('#lib-archive-open');
    await s.mark('archive', { mode: 'archive', archive: 'faite,manquee', agenda: '', overflowX: false });
    await capture('archive');
    await click('#lib-filters [data-filter="missed"]');
    await s.mark('manquées seulement', { archive: 'manquee' });
    await click('[data-key="lib:manquee"]');
    await s.mark('séance manquée ouverte', { ride: 'Refaire', restore: true, badge: /^Manquée/ });
    await click('#ed-restore');
    await s.mark('remise à faire', { mode: 'todo', agenda: 'manquee,retard,jour,bientot', restore: false, ride: 'Rouler', badge: /en retard/ });

    await page.evaluate(() => (location.hash = '#accueil'));
    await sleep(600);
    await s.mark('accueil', { home: 'manquee,retard,jour,bientot,amoi', homeLine: /^Aujourd’hui · / });
  } finally {
    await page.context().close();
  }
  const failures = [...s.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: s.list }, failures };
};
