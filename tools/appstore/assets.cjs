/**
 * Icône et écran de lancement de la coquille iOS, tirés du « M des cols » (public/favicon.svg) : `node tools/appstore/assets.cjs`.
 * L'icône est un carré plein, sans transparence ni coins arrondis (iOS les découpe lui-même).
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const ASSETS = path.join(ROOT, 'ios/App/App/Assets.xcassets');
const glyph = fs.readFileSync(path.join(ROOT, 'public/favicon.svg'), 'utf8').match(/<path[\s\S]*\/>/)[0];
const SKY = '#BFE0F0';

/** Un carré de `size` px, ciel plein, le M (dessiné sur 100 unités) occupant `share` de la largeur d'origine. */
const svg = (size, share) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><rect width="100" height="100" fill="${SKY}"/><g transform="translate(50 50) scale(${share}) translate(-50 -51.5)">${glyph}</g></svg>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const shoot = async (size, share, files) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0">${svg(size, share)}</body>`);
    const png = await page.screenshot();
    for (const file of files) fs.writeFileSync(path.join(ASSETS, file), png);
  };
  await shoot(1024, 0.88, ['AppIcon.appiconset/AppIcon-512@2x.png']);
  // L'écran de lancement est rogné aux bords selon l'appareil : le M reste petit, au centre.
  await shoot(2732, 0.22, ['', '-1', '-2'].map((n) => `Splash.imageset/splash-2732x2732${n}.png`));
  await browser.close();
})();
