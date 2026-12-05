/**
 * Chargement du garage de l'accueil sur le build de production, cache vide : à quel instant il est à l'écran, la plus
 * longue tâche, et ce qui a été téléchargé avant. Chrome sans fenêtre, sur le GPU de la machine, sans service worker.
 *
 *   npm run build && node tools/audit/serve.mjs "$PWD/dist" 4390
 *   node tools/perf/garage-load.mjs http://localhost:4390/ [passages] [mégabits/s] [ralentissement CPU]
 *
 * `DETAIL=1` : chaque fichier demandé avant l'image, avec ses instants de début et de fin.
 */
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const [url = 'http://localhost:4390/', repeats = '3', mbps = '0', cpu = '1'] = process.argv.slice(2);

const PROBE = () => {
  window.__lt = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
  const watch = new MutationObserver(() => {
    const home = document.querySelector('[data-view="accueil"] .home');
    if (!home?.dataset.garage || window.__garage) return;
    window.__garage = { at: performance.now(), state: home.dataset.garage };
  });
  addEventListener('DOMContentLoaded', () => watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-garage'] }));
};

const results = [];
for (let r = 0; r < Number(repeats); r++) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--headless=new', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-shader-disk-cache'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await context.newCDPSession(page);
  if (Number(mbps)) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: (Number(mbps) * 1e6) / 8, uploadThroughput: 1e6 });
  if (Number(cpu) > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(cpu) });
  await page.addInitScript(PROBE);
  await page.goto(url);
  await page.waitForFunction(() => window.__garage, null, { timeout: 120_000 });
  const out = await page.evaluate(() => {
    const { at, state } = window.__garage;
    const files = performance.getEntriesByType('resource').filter((e) => e.startTime < at);
    return {
      state,
      garageMs: Math.round(at),
      longestMs: Math.round(Math.max(0, ...window.__lt.filter((t) => t[0] < at).map((t) => t[1]))),
      kio: Math.round(files.reduce((s, e) => s + e.encodedBodySize, 0) / 1024),
      files: files.map((e) => ({ name: e.name.split('/').pop(), start: Math.round(e.startTime), end: Math.round(e.responseEnd), kio: Math.round(e.encodedBodySize / 1024) })),
    };
  });
  const { files, ...line } = out;
  console.log(JSON.stringify({ ...line, errors }));
  if (process.env.DETAIL && r === 0) for (const f of files) console.log(`  ${String(f.start).padStart(6)} → ${String(f.end).padStart(6)} ms  ${String(f.kio).padStart(5)} Kio  ${f.name}`);
  results.push(out);
  await browser.close();
}
const median = (k) => results.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(results.length / 2)];
console.log('médiane ' + JSON.stringify({ garageMs: median('garageMs'), longestMs: median('longestMs'), kio: median('kio') }));
