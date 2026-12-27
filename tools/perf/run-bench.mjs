/**
 * Banc de la sortie dans Chrome sans fenêtre, sur le GPU de la machine, images non plafonnées (pas de synchronisation
 * verticale) : la durée d'une image est alors son vrai coût. Le serveur de dev doit tourner (`PORT`, 5199 par défaut).
 *
 *   node tools/perf/run-bench.mjs [requête] [répétitions] [largeur] [hauteur]
 *
 * `ANDROID=1` : mesure sur le téléphone relié en USB, dans son Chrome (`adb forward tcp:9333 localabstract:chrome_devtools_remote`, `adb reverse tcp:<PORT> tcp:<PORT>`, serveur de dev sur 127.0.0.1) : l'onglet vide du Chrome du téléphone (ouvrez `about:blank` d'abord ; les autres onglets ne sont pas touchés), ni ralentissement du processeur ni taille de fenêtre imposés (`CPU`, largeur et hauteur ignorés).
 * `DPR=1.5` : la densité de pixels d'un écran à 150 % (défaut 1).
 * `PAGE=garage-bench` mesure le garage de l'accueil (`garage-bench.ts`) au lieu de la sortie. `SHOT=fichier.png` enregistre l'image de fin de passage. `CHROME` donne le chemin de Chrome ; `GPU=high` demande le GPU dédié (par défaut, celui que choisit Windows).
 * Écrit une ligne JSON par passage, puis la médiane des passages.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = process.env.PORT ?? '5199';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [query = '', repeats = '3', width = '1280', height = '800'] = process.argv.slice(2);

function launch(profile) {
  if (process.env.ANDROID) {
    const endpoint = fetch('http://localhost:9333/json/version').then(async (r) => (await r.json()).webSocketDebuggerUrl);
    return { child: { kill() {} }, endpoint };
  }
  const flags = [
    '--headless=new', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
    '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  ];
  // `VSYNC=1` : images cadencées comme à l'écran, au lieu d'être enchaînées sans limite.
  if (!process.env.VSYNC) flags.push('--disable-gpu-vsync', '--disable-frame-rate-limit');
  // `HEADFUL=1` : une vraie fenêtre, présentée à l'écran.
  if (process.env.HEADFUL) flags.splice(flags.indexOf('--headless=new'), 1, `--window-size=${width},${height}`);
  if (process.env.GPU === 'high') flags.push('--force_high_performance_gpu');
  // `GPU=soft` : rendu logiciel (SwiftShader), comme les machines d'intégration sans GPU.
  if (process.env.GPU === 'soft') flags.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu');
  const child = spawn(CHROME, [...flags, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = new Promise((resolve, reject) => {
    let buf = '';
    child.stderr.on('data', (d) => {
      buf += d;
      const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(buf);
      if (m) resolve(m[1]);
    });
    setTimeout(() => reject(new Error('Chrome ne répond pas')), 30_000);
  });
  return { child, endpoint };
}

async function attach(browserWs) {
  const httpBase = browserWs.replace(/^ws:/, 'http:').replace(/\/devtools\/.*$/, '');
  // Sur le téléphone : l'onglet vide (ou celui du banc, du passage d'avant) qui existe déjà, jamais ceux de la personne, sinon un onglet neuf.
  const list = async () => (await (await fetch(`${httpBase}/json/list`)).json()).filter((t) => t.type === 'page');
  const page = process.env.ANDROID
    ? ((await list()).find((t) => t.url === 'about:blank' || t.url.includes('/tools/perf/')) ?? (await (await fetch(`${httpBase}/json/new?about:blank`, { method: 'PUT' })).json()))
    : (await list())[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => ((ws.onopen = resolve), (ws.onerror = () => reject(new Error('DevTools refusé')))));
  let id = 0;
  const waiting = new Map();
  const errors = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && waiting.has(msg.id)) {
      const { resolve, reject } = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      waiting.set(++id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const close = () => {
    ws.close();
  };
  return { send, errors, close };
}

const evaluate = async (send, expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;

const profile = mkdtempSync(join(tmpdir(), 'banc-chrome-'));
const { child, endpoint } = launch(profile);
const runs = [];
try {
  const { send, errors, close } = await attach(await endpoint);
  await send('Page.enable');
  await send('Runtime.enable');
  // `CPU=3` : processeur de la page ralenti 3 fois, pour imiter une machine plus faible.
  if (process.env.CPU && !process.env.ANDROID) await send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU) });
  if (!process.env.ANDROID) await send('Emulation.setDeviceMetricsOverride', { width: Number(width), height: Number(height), deviceScaleFactor: Number(process.env.DPR ?? 1), mobile: false });
  // `SPY=1` : compte les programmes que la page demande au GPU (modules WGSL, pipelines) et leur durée de création.
  if (process.env.SPY) {
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        const s = (window.__spy = { modules: 0, wgslBytes: 0, render: 0, compute: 0, asyncDone: [], inflightMax: 0, labels: {}, sync: 0, syncMs: 0 });
        let inflight = 0;
        const P = GPUDevice.prototype;
        const csm = P.createShaderModule;
        const sizes = new WeakMap();
        s.slow = [];
        P.createShaderModule = function (d) { s.modules++; s.wgslBytes += (d.code || '').length; const m = csm.call(this, d); sizes.set(m, (d.code || '').length); return m; };
        for (const name of ['createRenderPipelineAsync', 'createComputePipelineAsync']) {
          const o = P[name];
          P[name] = function (d) {
            s[name.includes('Render') ? 'render' : 'compute']++;
            const t = performance.now();
            const order = s.render + s.compute;
            inflight++; s.inflightMax = Math.max(s.inflightMax, inflight);
            const k = (d.label || '').replace(/[0-9]+/g, '#').slice(0, 40);
            s.labels[k] = (s.labels[k] || 0) + 1;
            const kb = Math.round(((sizes.get(d.vertex && d.vertex.module) || 0) + (sizes.get(d.fragment && d.fragment.module) || 0)) / 1024);
            return o.call(this, d).finally(() => { inflight--; const ms = Math.round(performance.now() - t); s.asyncDone.push(ms); s.slow.push([ms, kb, d.label]); (s.firsts ??= {})[order] = [Math.round(t), ms, kb]; });
          };
        }
        for (const name of ['createRenderPipeline', 'createComputePipeline']) {
          const o = P[name];
          P[name] = function (d) { const t = performance.now(); const r = o.call(this, d); s.sync++; s.syncMs += performance.now() - t; return r; };
        }
      })();`,
    });
  }
  for (let r = 0; r < Number(repeats); r++) {
    await send('Page.navigate', { url: `http://localhost:${PORT}/tools/perf/${process.env.PAGE ?? 'ride-bench'}.html?${query}` });
    const t0 = Date.now();
    // `PROFILE_START=1` : le profil couvre le lancement (de la navigation à `rolling`), au lieu de 8 s de route.
    if (process.env.PROFILE_START) {
      await send('Profiler.enable');
      await send('Profiler.setSamplingInterval', { interval: 500 });
      await send('Profiler.start');
    }
    let profiled = !(process.env.PROFILE || process.env.PROFILE_START);
    for (;;) {
      await sleep(profiled ? 500 : 100);
      if (!profiled) {
        let t = '';
        try {
          t = await evaluate(send, 'document.title');
        } catch {
          /* changement de document */
        }
        if (t === 'rolling') {
          // `PROFILE=1` : profil du processeur pendant 8 s de route, temps propre par fonction.
          profiled = true;
          if (!process.env.PROFILE_START) {
            await send('Profiler.enable');
            await send('Profiler.setSamplingInterval', { interval: 200 });
            await send('Profiler.start');
            await sleep(8000);
          }
          const { profile } = await send('Profiler.stop');
          if (process.env.PROFILE_OUT) writeFileSync(process.env.PROFILE_OUT, JSON.stringify(profile));
          const self = new Map();
          const byId = new Map(profile.nodes.map((n) => [n.id, n]));
          const dt = profile.timeDeltas;
          profile.samples.forEach((id, i) => {
            const n = byId.get(id);
            const cf = n.callFrame;
            const key = `${cf.functionName || '(anonyme)'} ${cf.url.split('/').slice(-2).join('/').replace(/\?.*$/, '')}:${cf.lineNumber + 1}`;
            self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0) / 1000);
          });
          const total = [...self.values()].reduce((a, b) => a + b, 0);
          console.log(`profil (${Math.round(total)} ms) :`);
          for (const [k, v] of [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(`  ${v.toFixed(0).padStart(6)} ms  ${k}`);
          // Qui appelle les fonctions les plus lourdes : la pile, quatre niveaux au-dessus (`PROFILE_FN`, défaut writeBuffer).
          const parent = new Map();
          for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
          const name = (n) => `${n.callFrame.functionName || '(anonyme)'}:${n.callFrame.lineNumber + 1}`;
          const stacks = new Map();
          profile.samples.forEach((id, i) => {
            const n = byId.get(id);
            if (n.callFrame.functionName !== (process.env.PROFILE_FN ?? 'writeBuffer')) return;
            const chain = [];
            for (let p = parent.get(id), k = 0; p && k < 7; p = parent.get(p), k++) chain.push(name(byId.get(p)));
            const key = chain.join(' < ');
            stacks.set(key, (stacks.get(key) ?? 0) + (dt[i] ?? 0) / 1000);
          });
          console.log('appelé depuis :');
          for (const [k, v] of [...stacks.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`  ${v.toFixed(0).padStart(6)} ms  ${k}`);
        }
        continue;
      }
      let title = '';
      try {
        title = await evaluate(send, 'document.title');
      } catch {
        /* changement de document */
      }
      if (title === 'done') break;
      if (Date.now() - t0 > 600_000) throw new Error(`le banc n'a pas fini : ${errors.join(' | ')}`);
    }
    const res = await evaluate(send, 'window.__bench');
    if (process.env.SPY) {
      const spy = await evaluate(send, 'JSON.stringify(window.__spy)');
      const s = JSON.parse(spy);
      const d = s.asyncDone.sort((a, b) => a - b);
      console.log('SPY', JSON.stringify({ modules: s.modules, wgslKB: Math.round(s.wgslBytes / 1024), render: s.render, compute: s.compute, sync: s.sync, syncMs: Math.round(s.syncMs), inflightMax: s.inflightMax, asyncMed: d[d.length >> 1], asyncP90: d[Math.floor(d.length * 0.9)], asyncMax: d[d.length - 1], asyncSum: d.reduce((a, b) => a + b, 0) }));
      console.log('SPYFIRST', JSON.stringify(Object.entries(s.firsts).slice(0, 5)));
      console.log('SPYSLOW', JSON.stringify(s.slow.sort((a, b) => b[0] - a[0]).slice(0, 8)));
      console.log('SPYLABELS', JSON.stringify(Object.entries(s.labels).sort((a, b) => b[1] - a[1]).slice(0, 12)));
    }
    // `SHOT=fichier.png` : l'image de la fin du passage, pour vérifier ce que l'on mesure.
    if (process.env.SHOT) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(process.env.SHOT, Buffer.from(data, 'base64'));
    }
    if (r === 0) {
      res.gpu = await evaluate(
        send,
        `(async () => { const a = await navigator.gpu?.requestAdapter(); const gl = document.createElement('canvas').getContext('webgl2'); const e = gl?.getExtension('WEBGL_debug_renderer_info'); return [a?.info?.description || a?.info?.vendor || '', e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''].filter(Boolean).join(' / '); })()`,
      );
    }
    console.log(res.report ? [res.gpu ?? '', ...res.report].join('\n') : JSON.stringify(res));
    runs.push(res);
  }
  for (const e of errors) console.log(`erreur de la page : ${e}`);
  close();
} finally {
  child.kill();
  await sleep(300);
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* nettoyé plus tard par le système */
  }
}
const med = (k) => {
  const v = runs.map((r) => r[k]).sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
};
const keys = ['firstFrameMs', 'compileMs', 'startupLongest', 'startupBlockedMs', 'fps', 'p50', 'p95', 'p99', 'max', 'over33', 'over50', 'longTasks', 'longTaskMax', 'drawCalls', 'drawCallsMax', 'triangles', 'cpuFrame50', 'cpuFrame95', 'world50', 'world95', 'worldMax', 'render50', 'render95'];
console.log('médiane ' + JSON.stringify(Object.fromEntries(keys.map((k) => [k, med(k)]))));
