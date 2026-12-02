/**
 * Banc de la sortie : la vraie vue 3D (`RideView`), un cycliste simulé à vitesse constante, et la durée de chaque
 * image. Piloté par `run-bench.mjs` (voir README) ; le résultat est posé dans `window.__bench`.
 *
 * Paramètres d'URL : `course` (parcours, défaut celui de l'application), `speed` (km/h, défaut 45), `seconds` (durée
 * mesurée, défaut 60), `from` (m, départ), `quality=high|low`, `webgl` (force WebGL2), `hud=blur|flat` (le HUD de la
 * sortie par-dessus, en verre dépoli ou en aplat : le flou se recalcule à chaque image de la vue), `ablate` (ce que coûte
 * chaque partie du monde, masquée tour à tour, au lieu de la mesure ordinaire).
 */
import * as THREE from 'three/webgpu';
import { Journey } from '../../src/domain/sim/journey';
import { WORLDS } from '../../src/domain/course/courses/worlds';
import { RideView, type RenderStats } from '../../src/render/ride-view';
import { RideHud } from '../../src/ui/ride/hud';

const params = new URLSearchParams(location.search);
const num = (k: string, d: number) => (params.has(k) ? Number(params.get(k)) : d);
const speedKmh = num('speed', 45);
const seconds = num('seconds', 60);
const from = num('from', 0);

// Toutes les tâches longues depuis l'ouverture de la page : la construction et la compilation des shaders comprises.
const startupTasks: number[] = [];
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) startupTasks.push(e.duration);
}).observe({ type: 'longtask', buffered: true });

const canvas = document.getElementById('view') as HTMLCanvasElement;
const journey = new Journey(WORLDS, params.get('course') ?? undefined);
// `route=a,b` : routes à prendre aux carrefours, dans l'ordre (identifiants), avant et pendant la mesure.
const picks = (params.get('route') ?? '').split(',').filter(Boolean);
const steer = (x: number) => {
  journey.update(x);
  const p = journey.pendingJunction(x);
  const i = p && picks.length ? p.options.findIndex((o) => o.edgeId === picks[0]) : -1;
  if (i >= 0 && journey.choose(i)) picks.shift();
};
for (let x = 0; x <= from; x += 10) steer(x);

if (params.has('hud')) {
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none';
  document.body.append(root);
  new RideHud(root, journey, { flat: params.get('hud') === 'flat' });
}
const view = await RideView.create(canvas, journey, {
  quality: params.get('quality') === 'low' ? 'low' : 'high',
  forceWebGL: params.has('webgl'),
  dynamicResolution: false, // on mesure la scène, pas le réglage de la densité de pixels
});
const stats: RenderStats[] = [];
view.onStats = (s) => stats.push(s);

// Temps passé en JS par image : toute la fonction d'image, et dedans la mise à jour du monde (sol, arbres) et le rendu
// (préparation des appels de dessin ; le GPU travaille ensuite de son côté).
type Spy = { frame: (t: number) => void; world: { update: (...a: unknown[]) => void }; renderer: { render: (...a: unknown[]) => void } };
const spy = view as unknown as Spy;
const cpu = { frame: [] as number[], world: [] as number[], render: [] as number[] };
const timed = <A extends unknown[]>(fn: (...a: A) => void, into: number[]) => (...a: A) => {
  const t = performance.now();
  fn(...a);
  into.push(performance.now() - t);
};
spy.frame = timed(spy.frame.bind(view), cpu.frame);
spy.world.update = timed(spy.world.update.bind(spy.world), cpu.world);
spy.renderer.render = timed(spy.renderer.render.bind(spy.renderer), cpu.render);

let d = from;
const ride = (dtS: number) => {
  d += (speedKmh / 3.6) * dtS;
  steer(d);
  view.setState({ distanceM: d, speedKmh, cadenceRpm: 90, powerW: 220, ftpW: 250 });
};
ride(0);
await view.firstFrame;
const mark = (n: string) => performance.getEntriesByName(n)[0]?.startTime ?? NaN;
const startup = {
  firstFrameMs: Math.round(performance.now()),
  compileMs: Math.round(mark('ride:compile') - mark('ride:prime')),
  startupLongest: Math.round(Math.max(0, ...startupTasks)),
  startupBlockedMs: Math.round(startupTasks.reduce((a, b) => a + b, 0)),
};

const longTasks: number[] = [];
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) longTasks.push(e.duration);
}).observe({ type: 'longtask', buffered: false });

/** Images de plus de 100 ms pendant la mesure : leur durée et leur instant. */
const slow: string[] = [];
let t0 = performance.now();

/** Fait rouler pendant `s` secondes ; renvoie la durée de chaque image, en ms. */
const roll = (s: number) =>
  new Promise<number[]>((resolve) => {
    const frames: number[] = [];
    let last = performance.now();
    const end = last + s * 1000;
    const step = (now: number) => {
      const dt = now - last;
      if (dt > 100) slow.push(`${Math.round(dt)} ms à ${((now - t0) / 1000).toFixed(1)} s`);
      last = now;
      frames.push(dt);
      ride(Math.min(dt, 100) / 1000);
      if (now < end) requestAnimationFrame(step);
      else resolve(frames);
    };
    requestAnimationFrame(step);
  });

await roll(5); // la fin de la construction en tâche de fond, les caches chauds

// `ablate=1` : ce que coûte chaque partie du monde. Chaque partie est masquée tour à tour pendant `ablate` secondes
// (défaut 4), puis les ombres du soleil ; on compare la durée moyenne des images à celle de la scène complète. Les
// triangles sont ceux des objets que la caméra voit (instances comprises), ombres non comprises.
if (params.has('ablate')) {
  type Parts = { world: { group: THREE.Group; sun: THREE.DirectionalLight }; camera: THREE.PerspectiveCamera };
  const { world, camera } = view as unknown as Parts;
  const span = Number(params.get('ablate')) > 1 ? Number(params.get('ablate')) : 4;
  const meanMs = async () => {
    await roll(1);
    const f = await roll(span);
    return Math.round((f.reduce((a, b) => a + b, 0) / f.length) * 10) / 10;
  };
  const tris = (part: THREE.Object3D) => {
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let n = 0;
    part.traverseVisible((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.isMesh || !m.geometry) return;
      if (m.frustumCulled) {
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        if (!frustum.intersectsSphere(m.geometry.boundingSphere!.clone().applyMatrix4(m.matrixWorld))) return;
      }
      const g = m.geometry;
      const count = g.index ? g.index.count : (g.attributes.position?.count ?? 0);
      n += (count / 3) * (m.isInstancedMesh ? m.count : 1);
    });
    return Math.round(n);
  };
  const rows: Record<string, unknown>[] = [];
  const full = await meanMs();
  rows.push({ part: 'tout', ms: full, drawCalls: stats.at(-1)?.drawCalls, triangles: stats.at(-1)?.triangles });
  for (const [i, part] of world.group.children.entries()) {
    const t = tris(part);
    part.visible = false;
    const ms = await meanMs();
    part.visible = true;
    rows.push({ part: `${i}:${part.name || part.type}`, gainMs: Math.round((full - ms) * 10) / 10, triangles: t, drawCalls: stats.at(-1)?.drawCalls });
  }
  world.sun.castShadow = false;
  const noShadow = await meanMs();
  world.sun.castShadow = true;
  rows.push({ part: 'ombres', gainMs: Math.round((full - noShadow) * 10) / 10 });
  (window as unknown as { __bench: unknown }).__bench = { backend: view.backend, ablation: rows };
  document.title = 'done';
  await new Promise(() => {});
}
stats.length = 0;
longTasks.length = 0;
for (const v of Object.values(cpu)) v.length = 0;
document.title = 'rolling'; // le banc peut lancer son profil
slow.length = 0;
t0 = performance.now();
const frames = await roll(seconds);

const sorted = [...frames].sort((a, b) => a - b);
const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]!;
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const pct = (v: number[], p: number) => {
  const s = [...v].sort((a, b) => a - b);
  return Math.round((s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0) * 10) / 10;
};
(window as unknown as { __bench: unknown }).__bench = {
  backend: view.backend,
  ...startup,
  distanceM: Math.round(d - from),
  frames: frames.length,
  fps: Math.round((1000 / mean(frames)) * 10) / 10,
  p50: at(0.5),
  p95: at(0.95),
  p99: at(0.99),
  max: sorted[sorted.length - 1],
  over33: frames.filter((f) => f > 33.4).length,
  over50: frames.filter((f) => f > 50).length,
  longTasks: longTasks.length,
  longTaskMax: Math.max(0, ...longTasks),
  drawCalls: Math.round(mean(stats.map((s) => s.drawCalls))),
  drawCallsMax: Math.max(0, ...stats.map((s) => s.drawCalls)),
  triangles: Math.round(mean(stats.map((s) => s.triangles))),
  cpuFrame50: pct(cpu.frame, 0.5),
  cpuFrame95: pct(cpu.frame, 0.95),
  world50: pct(cpu.world, 0.5),
  world95: pct(cpu.world, 0.95),
  worldMax: pct(cpu.world, 1),
  render50: pct(cpu.render, 0.5),
  render95: pct(cpu.render, 0.95),
  slowFrames: slow,
};
// Recensement : objets dessinables de chaque partie du monde, et ceux que la caméra voit (sphère englobante).
type Census = { world: { group: THREE.Group }; camera: THREE.PerspectiveCamera };
const { world, camera } = view as unknown as Census;
const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
const census: Record<string, string> = {};
world.group.children.forEach((part, i) => {
  let all = 0;
  let seen = 0;
  part.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    all++;
    if (!m.frustumCulled) seen++;
    else {
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const s = m.geometry.boundingSphere!.clone().applyMatrix4(m.matrixWorld);
      if (frustum.intersectsSphere(s)) seen++;
    }
  });
  if (all) census[`${i}:${part.name || part.type}`] = `${seen}/${all}`;
});
(window as unknown as { __bench: Record<string, unknown> }).__bench.census = census;
document.title = 'done';
