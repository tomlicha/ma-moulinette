/**
 * Captures de la fiche App Store, aux tailles exigées : iPhone à Dynamic Island, écran moyen (2622 × 1206) et iPad 13 pouces (2752 × 2064),
 * en paysage. `node tools/appstore/screenshots.cjs <dossier>`. Serveur de dev : le trainer simulé y est proposé.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { startServer, sleep } = require('../e2e/lib.cjs');

const OUT = path.resolve(process.argv[2] ?? 'captures-appstore');
const DEVICES = {
  iphone: { viewport: { width: 874, height: 402 }, deviceScaleFactor: 3 },
  ipad: { viewport: { width: 1376, height: 1032 }, deviceScaleFactor: 2 },
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await startServer(5199);
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  try {
    for (const [name, device] of Object.entries(DEVICES)) {
      const context = await browser.newContext({ ...device, hasTouch: true, isMobile: true, locale: 'fr-FR' });
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
        if (navigator.bluetooth) navigator.bluetooth.getAvailability = async () => true;
        // Sans carte graphique, une image de la route prend des secondes : on espace les dessins.
        window.__moulinetteDrawEveryMs = 8000;
      });
      const page = await context.newPage();
      page.setDefaultTimeout(120_000);
      await page.route('**/api/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ user: null, methods: { strava: true, dev: false } }) }));
      const shot = async (label) => {
        await page.screenshot({ path: path.join(OUT, `${name}-${label}.png`), timeout: 180_000 });
        console.log(`${name}-${label}`);
      };
      const click = (id) => page.evaluate((i) => document.getElementById(i)?.click(), id);
      const view = async (v, wait) => {
        await page.evaluate((h) => (location.hash = '#' + h), v);
        await sleep(wait);
      };
      await page.goto(server.url, { waitUntil: 'load', timeout: 60_000 });
      await sleep(45_000);
      await shot('1-garage');
      await view('seances', 5000);
      await shot('3-seances');
      await view('accueil', 1000);
      await click('connect-sim');
      await sleep(3000);
      await view('sortie', 60_000);
      await shot('2-sortie');
      await context.close();
    }
  } finally {
    await browser.close();
    server.stop();
  }
})();
