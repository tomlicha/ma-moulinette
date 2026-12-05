/**
 * Deux images d'une même vue (`SHOT=` des bancs) : combien de pixels diffèrent, et une image qui les marque en magenta,
 * avec l'avant et l'après en réduit au-dessus.
 *
 *   node tools/perf/compare-images.mjs avant.png apres.png [differences.png]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const [before, after, out] = process.argv.slice(2);
const uri = (file) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const result = await page.evaluate(
  async ([a, b]) => {
    const load = (src) => new Promise((ok) => Object.assign(new Image(), { onload: (e) => ok(e.target), src }));
    const [A, B] = [await load(a), await load(b)];
    if (A.width !== B.width || A.height !== B.height) return { error: `tailles différentes : ${A.width}×${A.height} et ${B.width}×${B.height}` };
    const { width: w, height: h } = A;
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(A, 0, 0);
    const was = g.getImageData(0, 0, w, h).data;
    g.drawImage(B, 0, 0);
    const now = g.getImageData(0, 0, w, h);
    let pixels = 0;
    for (let i = 0; i < was.length; i += 4) {
      // En deçà de 12 niveaux sur 255, l'écart ne se voit pas.
      if (Math.max(...[0, 1, 2].map((k) => Math.abs(was[i + k] - now.data[i + k]))) <= 12) continue;
      pixels++;
      now.data.set([255, 0, 255, 255], i);
    }
    g.putImageData(now, 0, 0);
    const sheet = Object.assign(document.createElement('canvas'), { width: w, height: h * 1.5 });
    const s = sheet.getContext('2d');
    s.drawImage(A, 0, 0, w / 2, h / 2);
    s.drawImage(B, w / 2, 0, w / 2, h / 2);
    s.drawImage(canvas, 0, h / 2);
    return { pixels, percent: +((100 * pixels) / (w * h)).toFixed(3), url: sheet.toDataURL() };
  },
  [uri(before), uri(after)],
);
await browser.close();
if (result.error) throw new Error(result.error);
if (out) writeFileSync(out, Buffer.from(result.url.split(',')[1], 'base64'));
console.log(`${result.pixels} pixels différents (${result.percent} %)`);
