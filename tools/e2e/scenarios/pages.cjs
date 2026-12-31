'use strict';
// Les pages de contenu (référencement), statiques dans public/ : sur les cinq appareils, chacune s'affiche avec sa feuille de
// style, sans défiler en largeur, avec un bouton vers l'application assez grand pour le doigt ; l'écran Appareils y mène.
// Le serveur de dev les sert sous « .html » (en production, l'adresse est sans extension).
const { openPage, Steps } = require('../lib.cjs');

const PAGES = ['application-home-trainer-gratuite', 'home-trainer-ipad-iphone', 'home-trainers-compatibles', 'seances-zwo-erg-mrc'];

module.exports = async function pages({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const steps = new Steps((label) => Promise.resolve({ label }));

  // Depuis l'application : un lien par page, au bas de l'écran Appareils.
  await page.evaluate(() => (location.hash = '#appareils'));
  await page.locator('.seo-guides a').first().waitFor({ state: 'visible', timeout: 60_000 });
  const links = await page.evaluate(() =>
    [...document.querySelectorAll('.seo-guides a')].map((a) => ({ href: a.getAttribute('href'), height: a.getBoundingClientRect().height })),
  );
  await steps.mark('liens depuis l’application', {});
  const hrefs = links.map((l) => l.href).join(' ');
  if (hrefs !== PAGES.map((p) => `/${p}`).join(' ')) steps.fail(`liens des guides : ${hrefs}`);
  if (links.some((l) => l.height < 44)) steps.fail(`liens des guides trop petits pour le doigt : ${links.map((l) => Math.round(l.height)).join(', ')} px`);

  for (const slug of PAGES) {
    await page.goto(new URL(`/${slug}.html`, url).href, { waitUntil: 'load' });
    const got = await page.evaluate(() => {
      const cta = document.querySelector('.cta');
      const box = cta?.getBoundingClientRect();
      return {
        h1: document.querySelectorAll('h1').length,
        styled: cta ? getComputedStyle(cta).minHeight : null,
        cta: box ? { height: Math.round(box.height), bottom: Math.round(box.bottom) } : null,
        viewport: innerHeight,
        wide: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    await steps.mark(`page ${slug}`, {});
    if (got.h1 !== 1) steps.fail(`${slug} : ${got.h1} titres principaux`);
    if (got.styled !== '52px') steps.fail(`${slug} : feuille de style absente (${got.styled})`);
    if (got.wide) steps.fail(`${slug} : la page défile en largeur`);
    if (!got.cta || got.cta.height < 44) steps.fail(`${slug} : bouton vers l’application : ${JSON.stringify(got.cta)}`);
    // Sans défiler, même sur un téléphone couché : c'est la raison de la page.
    else if (got.cta.bottom > got.viewport) steps.fail(`${slug} : bouton sous le pli (${got.cta.bottom} px pour ${got.viewport} px)`);
  }

  await page.locator('.cta').first().click();
  await page.waitForSelector('[data-view="accueil"]', { state: 'attached', timeout: 60_000 });
  await steps.mark('retour à l’application', {});

  if (errors.length) steps.fail(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: steps.list }, failures: steps.failures };
};
