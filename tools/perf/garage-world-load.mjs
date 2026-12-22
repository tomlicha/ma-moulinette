/**
 * Ce qui se passe derrière le garage : la construction du monde de la sortie (repères `ride:*`), les tâches longues et
 * les images lentes entre l'apparition du garage et l'ouverture de la porte. Build de production, cache vide, Chrome
 * sans fenêtre, sans service worker.
 *
 *   npm run build && node tools/audit/serve.mjs <chemin natif de dist> 4390
 *   node tools/perf/garage-world-load.mjs http://localhost:4390/ [secondes] [ralentissement CPU] [mégabits/s]
 *
 * `TOP=n` : les n plus longues images d'animation avec leurs scripts (long-animation-frame).
 */
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const [url = 'http://localhost:4390/', seconds = '70', cpu = '1', mbps = '0'] = process.argv.slice(2);

const PROBE = () => {
  const P = (window.__w = { lt: [], gaps: [], loaf: [], garage: 0 });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => P.lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
  try {
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) =>
        P.loaf.push({ at: e.startTime, ms: e.duration, block: e.blockingDuration, scripts: e.scripts.map((s) => [s.invoker ?? s.type, (s.sourceURL || '').split('/').pop(), s.sourceFunctionName, Math.round(s.duration)]) }),
      ),
    ).observe({ type: 'long-animation-frame', buffered: true });
  } catch {}
  let last;
  const tick = (t) => {
    if (last !== undefined) P.gaps.push([t, t - last]);
    last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  addEventListener('DOMContentLoaded', () =>
    new MutationObserver(() => {
      const home = document.querySelector('[data-view="accueil"] .home');
      if (home?.dataset.garage && !P.garage) P.garage = performance.now();
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-garage'] }),
  );
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--headless=new', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-shader-disk-cache'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
if (Number(mbps)) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: (Number(mbps) * 1e6) / 8, uploadThroughput: 1e6 });
if (Number(cpu) > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(cpu) });
await page.addInitScript(PROBE);
// `PROFILE=1` : profil du processeur (échantillons du fil principal), agrégé par fonction ; à lire sur un build non minifié.
if (process.env.PROFILE) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  var profileAt = await page.evaluate(() => performance.now());
}
await page.goto(url);
await page.waitForTimeout(Number(seconds) * 1000);
const out = await page.evaluate(() => {
  const marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('ride:') || m.name.startsWith('dbg:')).map((m) => [m.name, Math.round(m.startTime)]));
  return { marks, slow: globalThis.__slow ?? [], ...window.__w };
});
let profile;
if (process.env.PROFILE) profile = (await cdp.send('Profiler.stop')).profile;
var profileAt;
await browser.close();

const g = out.garage;
const s = (ms) => (ms / 1000).toFixed(1) + ' s';
console.log(`garage à l'écran : ${s(g)}`);
let prev = g;
for (const [k, v] of Object.entries(out.marks).sort((a, b) => a[1] - b[1])) {
  console.log(`  ${k.padEnd(14)} ${s(v).padStart(7)}  (+${s(v - prev)})`);
  prev = v;
}
const after = out.lt.filter(([t]) => t >= g);
const frames = out.gaps.filter(([t]) => t >= g).map(([, d]) => d).sort((a, b) => a - b);
const q = (p) => frames[Math.min(frames.length - 1, Math.floor(frames.length * p))]?.toFixed(0);
const open = out.marks['ride:warm'] ?? out.marks['ride:compile'] ?? Infinity;
console.log(`tâches longues après le garage : ${after.length}, total ${s(after.reduce((a, [, d]) => a + d, 0))}, > 200 ms : ${after.filter(([, d]) => d > 200).length}, > 500 ms : ${after.filter(([, d]) => d > 500).length}, plus longue ${Math.round(Math.max(0, ...after.map(([, d]) => d)))} ms`);
console.log(`images après le garage : ${frames.length}, p50 ${q(0.5)} ms, p95 ${q(0.95)} ms, p99 ${q(0.99)} ms, > 100 ms : ${frames.filter((d) => d > 100).length}, pire ${Math.round(frames.at(-1))} ms`);
// Tâches longues par phase (entre repères).
const edges = [['garage→layout', g, out.marks['ride:layout']], ['layout→world', out.marks['ride:layout'], out.marks['ride:world']], ['world→prime', out.marks['ride:world'], out.marks['ride:prime']], ['prime→compile', out.marks['ride:prime'], out.marks['ride:compile']], ['compile→rest', out.marks['ride:compile'], out.marks['ride:rest']]];
console.log('par phase : durée · tâches longues (nombre, cumul, plus longue)');
for (const [name, a, b] of edges) {
  if (a == null || b == null) continue;
  const ts = out.lt.filter(([t]) => t >= a && t < b);
  console.log(`  ${name.padEnd(15)} ${s(b - a).padStart(7)} · ${String(ts.length).padStart(3)} · ${s(ts.reduce((x, [, d]) => x + d, 0)).padStart(7)} · ${Math.round(Math.max(0, ...ts.map(([, d]) => d)))} ms`);
}
if (process.env.SLOW) {
  console.log('tranches de Background.run de plus de 40 ms (début, durée, étape) :');
  const by = {};
  for (const [t, d, l] of out.slow) (by[l] ??= []).push(d);
  for (const [l, ds] of Object.entries(by).sort((a, b) => b[1].reduce((x, y) => x + y, 0) - a[1].reduce((x, y) => x + y, 0))) console.log(`  ${String(l).padEnd(18)} ${String(ds.length).padStart(3)} × · cumul ${String(ds.reduce((x, y) => x + y, 0)).padStart(5)} ms · max ${Math.max(...ds)} ms`);
}
if (process.env.TASKS) {
  console.log(`tâches longues de plus de ${process.env.TASKS} ms, avec le repère le plus proche avant elles :`);
  const marks = Object.entries(out.marks).sort((a, b) => a[1] - b[1]);
  for (const [t, d] of out.lt.filter(([t, d]) => t >= g && d >= Number(process.env.TASKS))) {
    const before = marks.filter(([, v]) => v <= t + d).at(-1);
    console.log(`  ${s(t).padStart(7)}  ${String(Math.round(d)).padStart(4)} ms  après ${before?.[0] ?? '-'} (+${before ? ((t - before[1]) / 1000).toFixed(2) : '-'} s)`);
  }
}
const top = Number(process.env.TOP ?? 0);
if (top) {
  console.log(`les ${top} plus longues images d'animation :`);
  for (const f of out.loaf.filter((f) => f.at >= g).sort((a, b) => b.ms - a.ms).slice(0, top)) console.log(`  ${s(f.at).padStart(7)}  ${Math.round(f.ms)} ms  ${JSON.stringify(f.scripts.slice(0, 3))}`);
}

if (profile) {
  // Temps propre par fonction, et temps cumulé (la fonction et tout ce qu'elle appelle).
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const self = new Map();
  const total = new Map();
  const key = (n) => `${n.callFrame.functionName || '(anonyme)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
  const t0 = profile.startTime;
  let i = 0;
  for (const id of profile.samples) {
    const dt = (profile.timeDeltas[i++] ?? 0) / 1000;
    if (dt > 100) continue;
    const at = (profile.startTime + profile.timeDeltas.slice(0, i).reduce((a, b) => a + b, 0)) / 1000;
    void at;
    const seen = new Set();
    for (let n = byId.get(id), first = true; n; n = byId.get(parent.get(n.id))) {
      const k = key(n);
      if (first) self.set(k, (self.get(k) ?? 0) + dt);
      first = false;
      if (!seen.has(k)) total.set(k, (total.get(k) ?? 0) + dt), seen.add(k);
    }
  }
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
  console.log('temps propre par fonction (ms, tout le chargement) :');
  for (const [k, v] of top(self, 25)) console.log(`  ${String(Math.round(v)).padStart(7)}  ${k}`);
  console.log('temps cumulé par fonction (ms) :');
  for (const [k, v] of top(total, 45)) console.log(`  ${String(Math.round(v)).padStart(7)}  ${k}`);
}

if (profile && process.env.LONG) {
  // Pour chaque tâche longue : ce qu'elle contenait (temps cumulé par fonction, fonctions de l'application d'abord).
  const min = Number(process.env.LONG);
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const times = [];
  let acc = 0;
  for (const d of profile.timeDeltas) times.push((acc += d) / 1000);
  const name = (n) => `${n.callFrame.functionName || '(anonyme)'} ${n.callFrame.url.split('/').pop().replace(/-[\w-]{8}\.js/, '.js')}:${n.callFrame.lineNumber + 1}`;
  console.log(`tâches longues de plus de ${min} ms, et leur contenu (temps cumulé) :`);
  for (const [t, d] of out.lt.filter(([t, d]) => t >= g && d >= min).sort((a, b) => a[0] - b[0])) {
    const total = new Map();
    for (let i = 0; i < profile.samples.length; i++) {
      const at = (profileAt ?? 0) + times[i];
      if (at < t || at > t + d) continue;
      const dt = (profile.timeDeltas[i + 1] ?? 500) / 1000;
      const seen = new Set();
      for (let n = byId.get(profile.samples[i]); n; n = byId.get(parent.get(n.id))) {
        const k = name(n);
        if (!seen.has(k)) (seen.add(k), total.set(k, (total.get(k) ?? 0) + dt));
      }
    }
    const rows = [...total].filter(([k]) => !/^\((root|program|idle)\)/.test(k) && !/^(run|next|tick) /.test(k)).sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.ROWS ?? 7));
    console.log(`  ${s(t)}  ${Math.round(d)} ms`);
    for (const [k, v] of rows) console.log(`      ${String(Math.round(v)).padStart(5)}  ${k}`);
  }
}
