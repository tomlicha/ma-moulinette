/**
 * Icônes de l'application installée, refaites à partir de public/favicon.svg (pas à chaque build) :
 *   - public/icon-192.png, icon-512.png : coins arrondis (Android n'accepte pas toujours le SVG à l'installation) ;
 *   - public/icon-maskable-512.png : fond plein, motif dans la zone sûre (cercle de 80 %) pour les icônes découpées ;
 *   - public/apple-touch-icon.png : 180 px, fond plein (iOS arrondit lui-même les coins) ;
 *   - public/favicon.ico : 32 et 48 px, pour qui demande /favicon.ico sans lire la page.
 *
 *   node tools/assets/app-icons.cjs
 */
const { chromium } = require('playwright');
const fs = require('fs');

const svg = fs.readFileSync('public/favicon.svg', 'utf8');
const square = svg.replace(/(<rect[^>]*?) rx="[^"]*"/, '$1');
const background = svg.match(/<rect[^>]*fill="([^"]+)"/)[1];
const glyph = svg.replace(/^[\s\S]*?<rect[^>]*\/>/, '').replace(/<\/svg>\s*$/, '');
// Le motif va jusqu'à 44 % du centre : réduit à 84 %, il tient dans le cercle de 40 %.
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${background}"/><g transform="translate(50 50) scale(.84) translate(-50 -51.5)">${glyph}</g></svg>`;

/** Un fichier .ico qui porte des PNG : l'en-tête, une entrée de 16 octets par taille, puis les images. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map((image) => image.png)]);
}

(async () => {
  const browser = await chromium.launch();
  const draw = async (source, size, path) => {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<html><body style="margin:0;background:transparent">${source.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}</body></html>`);
    const png = await page.screenshot({ path, omitBackground: true });
    await page.close();
    return png;
  };
  for (const [name, source, size] of [
    ['icon-192.png', svg, 192],
    ['icon-512.png', svg, 512],
    ['icon-maskable-512.png', maskable, 512],
    ['apple-touch-icon.png', square, 180],
  ]) {
    await draw(source, size, `public/${name}`);
  }
  const images = [];
  for (const size of [32, 48]) images.push({ size, png: await draw(svg, size) });
  fs.writeFileSync('public/favicon.ico', ico(images));
  await browser.close();
})();
