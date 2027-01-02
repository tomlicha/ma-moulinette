// node shot.cjs sortie.png spec.json largeur hauteur
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [out, specFile, w, h] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('http://localhost:5391/tools/preview/essais/view.html?spec=' + encodeURIComponent(fs.readFileSync(specFile, 'utf8')));
  try { await page.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 }); await page.waitForTimeout(800);
    const labels = process.env.LABELS ? process.env.LABELS.split('|') : [];
    await page.evaluate(([labels, h]) => labels.forEach((t, i) => { const d = document.createElement('div'); d.textContent = t; d.style.cssText = `position:fixed;left:16px;top:${i * h + 12}px;font:600 20px system-ui,sans-serif;color:#14202e`; document.body.append(d); }), [labels, +h / (labels.length || 1)]);
    await page.screenshot({ timeout: 180000, path: out }); }
  finally { console.log(errors.slice(0, 5).join('\n')); await browser.close(); }
})();
