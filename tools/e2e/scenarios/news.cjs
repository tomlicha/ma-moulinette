'use strict';
// La carte des nouveautés (src/ui/whatsnew/) : un cycliste dont le repère est ancien la voit à l'accueil, sans défilement,
// boutons de 44 px dans l'écran, plein écran sur téléphone couché ; « C'est parti » l'acquitte et elle ne revient pas.
const { openPage, sleep, Steps } = require('../lib.cjs');

module.exports = async function news({ browser, url }) {
  const { page, errors } = await openPage(browser, {}, url);
  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const dialog = document.getElementById('whatsnew-card');
      const card = dialog.querySelector('.wn-card');
      const buttons = [...dialog.querySelectorAll('button:not([hidden])')].map((b) => b.getBoundingClientRect());
      return {
        label,
        open: dialog.open,
        hero: dialog.querySelector('.wn-hero-title')?.textContent ?? '',
        scrolls: dialog.open ? [dialog, card].some((el) => el.scrollHeight > el.clientHeight + 1) : null,
        buttonsFit: dialog.open ? buttons.every((b) => b.width >= 44 && b.height >= 44 && b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight) : null,
        full: card ? card.getBoundingClientRect().height >= innerHeight - 1 : null,
        phone: matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches,
        read: localStorage.getItem('mamoulinette.whatsnew.read'),
      };
    }, label),
  );
  const waitOpen = () => page.waitForFunction(() => document.getElementById('whatsnew-card').open, undefined, { timeout: 10_000 }).catch(() => {});

  await page.evaluate(() => {
    localStorage.setItem('mamoulinette.whatsnew.announced', '2026-11-16');
    localStorage.setItem('mamoulinette.whatsnew.read', '2026-11-16');
    location.hash = '#accueil';
  });
  await page.reload({ waitUntil: 'load' });
  await waitOpen();
  await steps.mark('repère ancien : la carte s’ouvre à l’accueil', (s) => {
    if (!s.open) return 'la carte ne s’ouvre pas';
    if (!s.hero) return 'pas de titre de vedette';
    if (s.scrolls) return 'la carte défile';
    if (!s.buttonsFit) return 'un bouton fait moins de 44 px ou déborde';
    if (s.phone && !s.full) return 'sur téléphone couché, la carte n’est pas en plein écran';
    return undefined;
  });

  await page.locator('#whatsnew-card [data-w="go"]').click();
  await sleep(300);
  await steps.mark('« C’est parti » : fermée, tout est lu', { open: false, read: (v) => v > '2026-11-16' });
  await page.reload({ waitUntil: 'load' });
  await sleep(4000);
  await steps.mark('au lancement suivant : la carte ne revient pas', { open: false });
  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { steps: steps.list }, failures: steps.failures };
};
