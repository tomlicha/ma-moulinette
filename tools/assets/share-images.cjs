/**
 * Image de partage, refaite à la demande (pas à chaque build) :
 * public/og-image.jpg (1200 × 630), aperçu des liens partagés, vue de la Rive du lac sans la ligne de statistiques.
 * Les icônes de l'application : tools/assets/app-icons.cjs.
 *
 *   npx vite --port 5199 &   puis   node tools/assets/share-images.cjs
 *
 * Utilise le Chromium de Playwright, en WebGL2 (rendu logiciel accepté).
 */
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await p.goto('http://localhost:5199/tools/preview/index.html?shot=ride&course=rive&d=5900&renderer=webgl2');
  await p.waitForFunction(() => document.title === 'ready', null, { timeout: 180000 });
  await p.addStyleTag({ content: '#info{display:none!important}' });
  await p.waitForTimeout(1500);
  const c = await p.context().newCDPSession(p);
  const { data } = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
  fs.writeFileSync(process.argv[2] ?? 'public/og-image.jpg', Buffer.from(data, 'base64'));
  await b.close();
})();
