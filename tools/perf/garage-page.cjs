/**
 * L'accueil en garage mesuré sur la vraie page, porte levée sur le monde (ce que `garage-bench` ne dessine pas) : au repos
 * pendant des marches, puis au départ (« Rouler », trainer simulé) : images par seconde, processeur par boucle, canevas dessinés, occupation de la puce graphique.
 * Images cadencées comme à l'écran. Windows seulement (compteurs de la puce).
 *
 *   npm run build && node tools/audit/serve.mjs <chemin natif de dist> 4390
 *   node tools/perf/garage-page.cjs http://localhost:4390/ [largeur] [hauteur] [densité]
 *
 * `GPU=high` : carte dédiée. `ARRIVEE=1` : les 20 s qui suivent
 * l'apparition du garage. `SHOT=fichier.png` : l'image au repos. `DEPART=dossier` : des images du départ.
 */
const { execFile } = require('node:child_process');
const [url = 'http://localhost:4390/', W = '1920', H = '960', DPR = '1'] = process.argv.slice(2);
const { chromium } = require('playwright');
const noworld = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PROBE = () => {
  const P = (window.__p = { loops: {}, canvas: {}, gaps: [], lt: [], draws: 0, on: false });
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => {
    const label = (new Error().stack.split('\n')[2] ?? '?').trim().replace(/\(?https?:\/\/[^/]+\/assets\//, '').replace(/-[\w-]{8}\.js/, '').replace(/\)$/, '').replace(/:\d+$/, '');
    return raf((t) => {
      const s = performance.now();
      try {
        cb(t);
      } finally {
        if (P.on) (P.loops[label] ??= []).push(performance.now() - s);
      }
    });
  };
  let last;
  const tick = (t) => {
    if (P.on && last !== undefined) P.gaps.push(t - last);
    last = t;
    raf(tick);
  };
  raf(tick);
  new PerformanceObserver((l) => l.getEntries().forEach((e) => P.on && P.lt.push(e.duration))).observe({ type: 'longtask' });
  const count = (proto, ctxName) => {
    if (!proto) return;
    const orig = proto.getCurrentTexture;
    proto.getCurrentTexture = function () {
      if (P.on) {
        const k = `${this.canvas.id || this.canvas.className} ${this.canvas.width}x${this.canvas.height}`;
        P.canvas[k] = (P.canvas[k] ?? 0) + 1;
      }
      return orig.call(this);
    };
  };
  count(window.GPUCanvasContext?.prototype);
  for (const fn of ['draw', 'drawIndexed']) {
    const proto = window.GPURenderPassEncoder?.prototype;
    if (!proto) break;
    const orig = proto[fn];
    proto[fn] = function (...a) {
      if (P.on) P.draws++;
      return orig.apply(this, a);
    };
  }
};

const q = (v, p) => (v.length ? [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))] : 0);
const r1 = (x) => Math.round(x * 10) / 10;

/** Occupation 3D de la puce par le processus GPU de Chrome, en % (somme des moteurs). */
const gpuBusy = (pid) =>
  new Promise((ok) => {
    const ps = `$r = 1..6 | ForEach-Object { $s = (Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Where-Object { $_.Name -like 'pid_${pid}_*engtype_3D' } | Measure-Object UtilizationPercentage -Sum).Sum; Start-Sleep -Milliseconds 700; [int]$s }; $r -join ','`;
    execFile('powershell.exe', ['-NoProfile', '-Command', ps], (e, out) => ok(String(out).trim().split(',').map(Number)));
  });

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: !process.env.HEADFUL, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.env.GPU === 'high' ? ['--force_high_performance_gpu'] : [])] });
  const context = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: +DPR, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(PROBE);
  await page.goto(url);
  await page.waitForSelector('[data-view="accueil"] .home[data-garage="ready"]', { timeout: 120_000 });
  const readyAt = Date.now();
  if (process.env.ARRIVEE) {
    await page.evaluate(() => Object.assign(window.__p, { gaps: [], lt: [], on: true }));
    for (let k = 0; k < 4; k++) {
      await sleep(5000);
      const P = await page.evaluate(() => { const P = window.__p; const out = { gaps: P.gaps.splice(0), lt: P.lt.splice(0), porte: !!document.querySelector('.ride-underlay') }; return out; });
      console.log(JSON.stringify({ arrivee: `${k * 5}-${k * 5 + 5} s`, fps: r1((1000 * P.gaps.length) / P.gaps.reduce((a, b) => a + b, 0)), gapMax: r1(Math.max(0, ...P.gaps)), au_dela_de_100ms: P.gaps.filter((g) => g > 100).length, longTasks: P.lt.length, porteLevee: P.porte }));
    }
    await browser.close();
    return;
  }
  let doorS = null;
  if (!noworld) {
    await page.waitForSelector('.ride-underlay', { state: 'attached', timeout: 180_000 });
    doorS = Math.round((Date.now() - readyAt) / 100) / 10;
  }
  await sleep(25_000); // le reste des programmes se prépare (compileRest)
  const marks = await page.evaluate(() => performance.getEntriesByType('mark').map((m) => m.name + ' ' + Math.round(m.startTime)));
  console.log(JSON.stringify({ porteLeveeApresGarageS: doorS, marks }));
  const bcdp = await browser.newBrowserCDPSession();
  const procs = (await bcdp.send('SystemInfo.getProcessInfo')).processInfo;
  const gpuPid = procs.find((p) => p.type === 'GPU')?.id;
  const info = await page.evaluate(async () => {
    const a = await navigator.gpu?.requestAdapter();
    return { gpu: a?.info?.description || a?.info?.vendor, underlay: !!document.querySelector('.ride-underlay'), dpr: devicePixelRatio };
  });

  const cpuOf = async () => (await bcdp.send('SystemInfo.getProcessInfo')).processInfo.reduce((m, p) => ((m[p.type] = (m[p.type] ?? 0) + p.cpuTime), m), {});
  const measure = async (name, act) => {
    await page.evaluate(() => Object.assign(window.__p, { loops: {}, canvas: {}, gaps: [], lt: [], draws: 0, on: true }));
    const cpu0 = await cpuOf();
    const t0 = Date.now();
    let stop = false;
    const acting = act ? act(() => stop) : Promise.resolve();
    const busy = await gpuBusy(gpuPid);
    stop = true;
    await acting;
    const s = (Date.now() - t0) / 1000;
    const cpu1 = await cpuOf();
    const P = await page.evaluate(() => ((window.__p.on = false), window.__p));
    const frames = P.gaps.length;
    console.log(
      JSON.stringify({
        scene: name,
        fps: r1(1000 / (P.gaps.reduce((a, b) => a + b, 0) / frames)),
        gapP50: r1(q(P.gaps, 0.5)),
        gapP95: r1(q(P.gaps, 0.95)),
        gpu3dPct: Math.round(busy.reduce((a, b) => a + b, 0) / busy.length),
        cpuPct: Object.fromEntries(['renderer', 'GPU'].map((k) => [k, Math.round(((cpu1[k] - cpu0[k]) / s) * 100)])),
        longTasks: P.lt.length,
        drawsPerS: Math.round(P.draws / s),
        canvasPerS: Object.fromEntries(Object.entries(P.canvas).map(([k, v]) => [k, r1(v / s)])),
        loops: Object.fromEntries(Object.entries(P.loops).map(([k, v]) => [k, { perS: r1(v.length / s), p50: r1(q(v, 0.5)), p95: r1(q(v, 0.95)) }])),
      }),
    );
  };

  console.log(JSON.stringify({ ...info, gpuPid }));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await measure('repos');
  // Il marche : penderie (vestiaire) ouverte puis refermée (Échap), en boucle ; il y pose entre les deux.
  await measure('marche', async (done) => {
    while (!done()) {
      await page.locator('[data-spot="wardrobe"]').click({ timeout: 10_000, force: true }).catch(() => {});
      await sleep(1800);
      await page.keyboard.press('Escape');
      await sleep(1800);
    }
  });
  await sleep(3000);
  // Le départ : un trainer simulé, « Rouler », jusqu'à l'écran Sortie.
  await page.evaluate(() => (location.hash = '#appareils'));
  await sleep(500);
  await page.evaluate(() => document.getElementById('connect-sim').click());
  await sleep(2500);
  await page.evaluate(() => (location.hash = '#accueil'));
  await page.waitForSelector('.ride-underlay', { state: 'attached', timeout: 180_000 });
  await sleep(4000);
  await page.evaluate(() => Object.assign(window.__p, { loops: {}, canvas: {}, gaps: [], lt: [], draws: 0, on: true }));
  const t0 = Date.now();
  await page.locator('#home-ride').click();
  // Des images du trajet, pour l'œil : la route doit remplir tout ce que le garage laisse voir.
  for (let k = 0; process.env.DEPART && k < 40; k++) {
    if (await page.evaluate(() => location.hash === '#sortie')) break;
    await page.screenshot({ path: `${process.env.DEPART}/depart-${String(k).padStart(2, '0')}.png` });
  }
  await page.waitForFunction(() => location.hash === '#sortie', null, { timeout: 90_000 });
  const D = await page.evaluate(() => ((window.__p.on = false), window.__p.gaps));
  console.log(JSON.stringify({ scene: 'depart', dureeS: r1((Date.now() - t0) / 1000), fps: r1(1000 / (D.reduce((a, b) => a + b, 0) / D.length)), gapP50: r1(q(D, 0.5)), gapP95: r1(q(D, 0.95)), gapMax: r1(Math.max(...D)) }));
  await sleep(2000);
  if (process.env.DEPART) await page.screenshot({ path: `${process.env.DEPART}/sortie.png` });
  if (errors.length) console.log('erreurs ' + errors.join(' | '));
  await browser.close();
})();
