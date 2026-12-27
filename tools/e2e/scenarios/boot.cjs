'use strict';
// Démarrage : la composition (src/composition/) s'exécute en entier, sur ordinateur et sur iPhone en paysage, sans erreur
// de la page, et l'accueil est affiché dans son état de départ. Une lecture trop précoce d'un objet d'un autre module de
// composition (un `w.x` encore vide) se voit ici, à chaque poussée, avant tout autre scénario.
const { openPage, sleep, Steps, activeProfile } = require('../lib.cjs');

// Avec `--profile`, l'appareil demandé remplace cette liste (lib.cjs).
const PROFILES = (devices) => activeProfile() ? [{ name: activeProfile().label, options: {} }] : [
  { name: 'ordinateur', options: { viewport: { width: 1280, height: 800 } } },
  // Plein écran de l'iPhone 13 en paysage, jamais la fenêtre réduite de Safari (CLAUDE.md).
  { name: 'iPhone 13 paysage', options: { ...devices['iPhone 13 landscape'], viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } } },
];

/** Dans la page : le logo de la barre du haut affichée (« m » et nom visibles, dans la pastille et dans l'écran). */
function readLogo() {
  const brand = [...document.querySelectorAll('.home-brand')].find((e) => e.getClientRects().length > 0);
  const phone = matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 460px)').matches;
  if (!brand) return { phone, mark: false, name: false, fits: false };
  const box = brand.getBoundingClientRect();
  const parts = [...brand.querySelectorAll('.logo-mark, .logo-nom')].filter((e) => e.getClientRects().length > 0);
  const inside = (r) => r.width > 0 && r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
  return {
    phone,
    mark: parts.some((e) => e.matches('.logo-mark')),
    name: parts.some((e) => e.matches('.logo-nom')),
    fits: parts.every((e) => inside(e.getBoundingClientRect())) && box.left >= 0 && box.right <= innerWidth,
  };
}

module.exports = async function boot({ playwright, browser, url }) {
  const steps = [];
  const failures = [];
  const errors = [];
  for (const profile of PROFILES(playwright.devices)) {
    const { page, errors: errs } = await openPage(browser, profile.options, url);
    await sleep(2500);
    const s = new Steps((label) =>
      page.evaluate(
        (label) => {
          const t = (id) => document.getElementById(id)?.textContent?.trim() ?? null;
          const visible = (id) => {
            const e = document.getElementById(id);
            return !!e && e.getClientRects().length > 0;
          };
          return {
            label,
            state: t('state'),
            ride: t('ride-toggle'),
            homeVisible: visible('home-ride'),
            connectSim: !!document.getElementById('connect-sim'),
            hash: location.hash,
          };
        },
        label,
      ),
    );
    await s.mark(`${profile.name} : accueil au démarrage`, { state: 'Non connecté', ride: 'Démarrer la sortie', homeVisible: true, connectSim: true });
    // Un appui sur un bouton ne laisse ni rectangle de surbrillance ni texte sélectionné (boutons ronds).
    const marked = await page.evaluate(() =>
      [...document.querySelectorAll('button')]
        .filter((b) => {
          const c = getComputedStyle(b);
          const highlight = c.getPropertyValue('-webkit-tap-highlight-color');
          const select = c.getPropertyValue('user-select') || c.getPropertyValue('-webkit-user-select');
          return select !== 'none' || (highlight !== '' && highlight !== 'rgba(0, 0, 0, 0)');
        })
        .map((b) => b.id || b.className),
    );
    if (marked.length) failures.push(`${profile.name} : boutons à sélection carrée : ${marked.slice(0, 5).join(', ')}`);
    // Chaque écran s'ouvre sans erreur : leurs vues sont toutes créées au démarrage.
    for (const hash of ['#appareils', '#seances', '#sortie', '#accueil']) {
      await page.evaluate((h) => (location.hash = h), hash);
      await sleep(400);
      await s.mark(`${profile.name} : ${hash}`, { hash });
      if (hash === '#accueil' || hash === '#seances') {
        const logo = await page.evaluate(readLogo);
        // Le « m » partout, le nom avec lui, sauf sur le rail des séances d'un téléphone ; rien ne sort de sa pastille.
        const rail = hash === '#seances' && logo.phone;
        if (!logo.mark || logo.name === rail || !logo.fits) failures.push(`${profile.name} : ${hash}, logo ${JSON.stringify(logo)}`);
      }
      if (hash !== '#sortie') continue;
      // Le menu de la sortie : ni séance, ni enregistrement, ni moteur de rendu, ni journal (docs/design/sortie.md).
      const menu = await page.evaluate(() => {
        const d = document.getElementById('ride-menu');
        d.showModal();
        const titles = [...d.querySelectorAll('h3, summary, .rm-nav a')].filter((e) => e.getClientRects().length > 0).map((e) => e.textContent.trim());
        d.close();
        return titles;
      });
      const unwanted = menu.filter((t) => /^(Séances?|Enregistrement|Moteur de rendu|Journal)$/.test(t));
      if (unwanted.length || !menu.includes('Accueil')) failures.push(`${profile.name} : menu de la sortie inattendu : ${menu.join(', ')}`);
    }
    steps.push(...s.list);
    failures.push(...s.failures);
    errors.push(...errs);
    await page.context().close();
  }
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps, log: [] }, failures };
};
