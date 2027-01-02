'use strict';
// Les langues (src/domain/language/arrival.ts) : un appareil en anglais se voit proposer l'anglais dans le navigateur, et
// le reçoit d'emblée dans l'application installée ; Réglages → Langue change d'adresse et le choix est gardé ; rien ne
// déborde, même en allemand.
const { openPage, sleep, Steps, activeProfile } = require('../lib.cjs');

module.exports = async function langues({ browser, url }) {
  const installed = !!activeProfile()?.standalone;
  // D'abord une page sans l'application : installée, elle change d'adresse pendant son chargement.
  const { page, errors } = await openPage(browser, { locale: 'en-US' }, new URL('/conditions.html', url).href);
  const origin = new URL(url).origin;
  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const inside = (el) => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
      };
      const menu = [...document.querySelectorAll('#garage-menu:not([hidden]) button')];
      const offer = document.querySelector('.language-offer');
      const select = document.getElementById('garage-language');
      const panel = document.querySelector('#garage-settings[data-open]');
      return {
        label,
        path: location.pathname,
        lang: document.documentElement.lang,
        offer: offer ? offer.lang : '',
        offerFits: offer ? inside(offer) && [...offer.querySelectorAll('button')].every((b) => inside(b) && b.getBoundingClientRect().height >= 44) : null,
        menu: menu.map((b) => b.querySelector('span').textContent).join(' '),
        menuFits: menu.every((b) => inside(b) && b.querySelector('span').scrollWidth <= b.clientWidth),
        panelTitle: panel?.querySelector('h2').textContent ?? '',
        select: panel ? select.value : '',
        selectFits: panel ? inside(select) && select.getBoundingClientRect().height >= 44 : null,
        news: [...document.querySelectorAll('#whatsnew-journal[open] .wnj-name')].map((h) => h.textContent).join(' | '),
      };
    }, label),
  );
  const home = () => page.waitForSelector('#garage-menu:not([hidden]) button', { timeout: 120_000 });
  const settings = async () => {
    await page.locator('[data-menu="settings"]').click();
    await page.waitForSelector('#garage-settings[data-open]');
    await sleep(600); // le panneau glisse
  };
  const pick = async (lang, path) => {
    await page.locator('#garage-language').selectOption(lang);
    await page.waitForURL((u) => u.pathname === path, { timeout: 60_000 });
    await page.waitForLoadState('load');
    await home();
  };

  await page.goto(`${origin}/#accueil`, { waitUntil: 'commit' });
  if (installed) {
    await page.waitForURL((u) => u.pathname === '/en/', { timeout: 60_000 });
    await home();
    await steps.markWhen('application installée, appareil en anglais : ouverte en anglais', { path: '/en/', lang: 'en', offer: '', menuFits: true });
  } else {
    await home();
    await page.waitForSelector('.language-offer', { timeout: 30_000 });
    await steps.mark('navigateur en anglais : l’anglais est proposé, rien n’a basculé', { path: '/', offer: 'en', offerFits: true });
    await page.locator('.language-offer [data-choice="yes"]').click();
    await page.waitForURL((u) => u.pathname === '/en/', { timeout: 60_000 });
    await page.evaluate(() => (location.hash = '#accueil'));
    await home();
    await steps.markWhen('« Use English » : l’application en anglais', { path: '/en/', lang: 'en', offer: '', menuFits: true });
  }
  await steps.mark('menu en anglais', { menu: (m) => m.includes('Settings') && !m.includes('Réglages') });

  await settings();
  await steps.markWhen('réglages : la langue affichée', { panelTitle: 'Settings', select: 'en', selectFits: true });
  await pick('de', '/de/');
  await steps.markWhen('en allemand : le menu tient', { path: '/de/', lang: 'de', menu: (m) => m.includes('Einstellungen'), menuFits: true });
  await settings();
  await steps.markWhen('réglages en allemand', { panelTitle: 'Einstellungen', select: 'de', selectFits: true });
  await page.locator('#garage-settings [data-row="news"]').click();
  await page.waitForSelector('#whatsnew-journal[open] .wnj-name', { timeout: 30_000 });
  await steps.mark('nouveautés en allemand : l’arrivée des langues', { news: (n) => n.includes('Auf Englisch, Deutsch und Spanisch') });

  // Le choix est gardé : la racine, adresse de l'application, y ramène.
  await page.goto(`${origin}/#accueil`, { waitUntil: 'commit' });
  await page.waitForURL((u) => u.pathname === '/de/', { timeout: 60_000 });
  await home();
  await steps.mark('à la racine, le choix est gardé', { path: '/de/', offer: '' });

  await settings();
  await pick('fr', '/');
  await steps.markWhen('retour au français', { path: '/', lang: 'fr-CA', offer: '', menu: (m) => m.includes('Réglages') });

  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);
  await page.context().close();
  return { trace: { steps: steps.list }, failures: steps.failures };
};
