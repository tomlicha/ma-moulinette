/**
 * Banc de la sortie : la vraie vue 3D (`RideView`), un cycliste simulé à vitesse constante, et la durée de chaque
 * image. Piloté par `run-bench.mjs` (voir README) ; le résultat est posé dans `window.__bench`.
 *
 * Paramètres d'URL : `course` (parcours, défaut celui de l'application), `speed` (km/h, défaut 45), `seconds` (durée
 * mesurée, défaut 60), `from` (m, départ), `quality=high|low`, `webgl` (force WebGL2), `christmas` (décor de Noël, actif dans
 * l'application du 25 novembre au 6 janvier : sans lui, le banc ne mesure pas ce que voient les utilisateurs), `hiver` (la neige de Montréal et de Mont-Tremblant), `hud=blur|flat` (le HUD de la
 * sortie par-dessus, en verre dépoli ou en aplat : le flou se recalcule à chaque image de la vue), `libre` (sans le
 * bridage à 30 images par seconde), `pret` (ne rouler
 * qu'une fois tous les programmes graphiques préparés), `gpu` (à l'arrêt en `from`, temps de chaque passe et des plus
 * gros dessins sur la puce graphique, voir `gpu-passes.ts`), `ablate` (ce que coûte
 * chaque partie du monde, masquée tour à tour, au lieu de la mesure ordinaire), `draws` (appels de dessin, triangles et
 * instances d'une image par partie du monde et par passe, et tampons renvoyés au GPU), `hitches` (pour chaque image de
 * plus de 100 ms pendant `seconds`, les fonctions du moteur où le temps est passé, et les objets dont l'état de nœuds s'est
 * construit pendant l'image, c'est-à-dire dessinés pour la première fois : `built`, avec leur nom, leurs sommets et ms).
 */
import * as THREE from 'three/webgpu';
import { Journey } from '../../src/domain/sim/journey';
import { WORLDS } from '../../src/domain/course/courses/worlds';
import { RideView, type RenderStats } from '../../src/render/ride-view';
import { setVirtualRiders } from '../../src/render/riders/group-formation';
import { RideHud } from '../../src/ui/ride/hud';
import { measureGpuPasses } from './gpu-passes';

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
// `nobaked` : le monde se calcule même si un fichier précalculé existe (`npm run bake`), pour comparer.
const baked = params.has('nobaked') ? {} : undefined;
const view = await RideView.create(canvas, journey, {
  baked,
  quality: params.get('quality') === 'low' ? 'low' : 'high',
  forceWebGL: params.has('webgl'),
  christmas: params.has('christmas'),
  winter: params.has('hiver'), // Montréal et Mont-Tremblant sous la neige (du 1er décembre au 1er mars dans l'application)
  dynamicResolution: params.has('dyn'), // sans `dyn`, on mesure la scène, pas le réglage de la densité de pixels
});
const stats: RenderStats[] = [];
// `libre` : sans la cadence régulière de 30 images par seconde, pour mesurer ce que la machine peut tenir.
if (params.has('libre')) (view as unknown as { cadence: { due: () => boolean } }).cadence.due = () => true;
view.onStats = (s) => stats.push(s);
// `dyn` : les changements de densité du régulateur (secondes depuis l'ouverture de la page, densité).
const resolutionChanges: Array<[number, number]> = [];
view.onResolution = (r) => resolutionChanges.push([Math.round(performance.now() / 100) / 10, r]);
setVirtualRiders(num('riders', 0)); // `riders=N` : autant de coureurs en peloton avec moi (séance de groupe)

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
/** Instants des images vraiment fabriquées (la vue peut n'en faire qu'un rafraîchissement sur deux). */
const shown: number[] = [];
const frame = spy.frame;
const update = spy.world.update.bind(spy.world);
let frameAt = 0;
spy.frame = (t: number) => {
  frameAt = t;
  frame(t);
};
spy.world.update = (...a: unknown[]) => {
  shown.push(frameAt);
  update(...a);
};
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

const device = (view as unknown as { renderer: { backend: { device?: GPUDevice } } }).renderer.backend.device;
// Programmes graphiques compilés d'un bloc en route (WebGPU) : chacun fige l'image sur un GPU modeste. Ceux préparés
// d'avance (`compileAsync`) passent par `createRenderPipelineAsync` et ne comptent pas.
const blocking: string[] = [];
if (device) {
  const create = device.createRenderPipeline.bind(device);
  device.createRenderPipeline = (descriptor) => {
    blocking.push(`${descriptor.label ?? ''} à ${Math.round(d)} m`);
    return create(descriptor);
  };
}

const longTasks: number[] = [];
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) longTasks.push(e.duration);
}).observe({ type: 'longtask', buffered: false });

/** Images de plus de 100 ms pendant la mesure : leur durée et leur instant. */
const slow: string[] = [];
/** `slow=40` : le seuil (ms) des images lentes relevées dans `slowFrames` (défaut 100). */
const slowMs = num('slow', 100);
let t0 = performance.now();

/** Fait rouler pendant `s` secondes ; renvoie la durée de chaque image, en ms. */
const roll = (s: number) =>
  new Promise<number[]>((resolve) => {
    const frames: number[] = [];
    let last = performance.now();
    const end = last + s * 1000;
    const step = (now: number) => {
      const dt = now - last;
      if (dt > slowMs) {
        const last = (v: number[]) => Math.round((v.at(-1) ?? 0) * 10) / 10;
        slow.push(`${Math.round(dt)} ms à ${((now - t0) / 1000).toFixed(1)} s, ${Math.round(d - from)} m (processeur : image ${last(cpu.frame)}, monde ${last(cpu.world)}, rendu ${last(cpu.render)})`);
      }
      last = now;
      frames.push(dt);
      ride(Math.min(dt, 100) / 1000);
      if (now < end) requestAnimationFrame(step);
      else resolve(frames);
    };
    requestAnimationFrame(step);
  });

// `pret=1` : attendre, à l'arrêt, que tous les programmes soient préparés (`compileRest`), comme quand la vue a été
// préparée avant le départ.
if (params.has('pret')) while (Number.isNaN(mark('ride:rest'))) await new Promise((resolve) => setTimeout(resolve, 200));
// `attente=N` : N secondes de plus à l'arrêt après `pret`, pour laisser la préparation des lots proches se faire.
if (params.has('attente')) await new Promise((resolve) => setTimeout(resolve, Number(params.get('attente')) * 1000));
await roll(5); // la fin de la construction en tâche de fond, les caches chauds

// `gpu=1` : à l'arrêt en `from`, une fois le monde complet autour (voir `gpu-passes.ts`).
if (params.has('gpu')) {
  d = from;
  const still = (count: number) =>
    new Promise<void>((resolve) => {
      let n = 0;
      const step = () => {
        view.setState({ distanceM: d, speedKmh: 0, cadenceRpm: 0, powerW: 0, ftpW: 250 });
        if (++n < count) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  await still(200);
  (window as unknown as { __bench: unknown }).__bench = { backend: view.backend, report: await measureGpuPasses(view, still) };
  document.title = 'done';
  await new Promise(() => {});
}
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
// `draws=1` : appels de dessin d'une image dessinée moyenne, par partie du monde et par passe (vue, ombres), au lieu de la mesure.
// `draws=2` : en plus, une ligne par objet distinct (maillage, matériau, sommets, instances) : ce qui coûte un appel, et où.
if (params.has('draws')) {
  type Parts = { world: { group: THREE.Group }; scene: THREE.Scene; renderer: { renderObject: (...a: unknown[]) => void; render: (...a: unknown[]) => void } };
  const { world, scene, renderer } = view as unknown as Parts;
  const partOf = new Map<THREE.Object3D, string>();
  world.group.children.forEach((part, i) => part.traverse((o) => partOf.set(o, `${i}:${part.name || part.type}`)));
  const tally = new Map<string, { view: number; shadow: number; instances: number; tris: number }>();
  const original = renderer.renderObject.bind(renderer);
  // Les images dessinées, pas les images de la boucle (à 30 par seconde sur 60, la moitié ne dessine rien) : chacune
  // compte un rendu par cascade d'ombre (caméra orthographique) et un rendu de la vue.
  let drawn = 0;
  const originalRender = renderer.render.bind(renderer);
  renderer.render = (...a: unknown[]) => {
    if (!(a[1] as THREE.OrthographicCamera).isOrthographicCamera) drawn++;
    originalRender(...a);
  };
  const objects = new Map<string, number>();
  renderer.renderObject = (...a: unknown[]) => {
    const [object, , camera] = a as [THREE.Object3D, THREE.Scene, THREE.Camera];
    let key = partOf.get(object);
    if (!key) {
      let o: THREE.Object3D | null = object;
      while (o && o.parent && o.parent !== scene) o = o.parent;
      key = `hors monde:${scene.children.indexOf(o!)}:${object.name || (object as THREE.Mesh).geometry?.type}`;
    }
    const t = tally.get(key) ?? { view: 0, shadow: 0, instances: 0, tris: 0 };
    const g = a[3] as THREE.BufferGeometry;
    const grp = a[5] as { count: number } | null;
    const per = grp ? grp.count : g.index ? g.index.count : (g.attributes.position?.count ?? 0);
    t.tris += (per / 3) * ((object as THREE.InstancedMesh).isInstancedMesh ? (object as THREE.InstancedMesh).count : 1);
    if (params.get('draws') === '2') {
      const m = object as THREE.Mesh;
      const k = `${key} | ${(camera as THREE.OrthographicCamera).isOrthographicCamera ? 'ombre' : 'vue'} | ${m.name || m.type} | ${(m.material as THREE.Material | undefined)?.type} | ${m.geometry?.attributes.position?.count} sommets | ${(m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 0} instances`;
      objects.set(k, (objects.get(k) ?? 0) + 1);
    }
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) t.shadow++;
    else t.view++;
    t.instances += (object as THREE.InstancedMesh).isInstancedMesh ? (object as THREE.InstancedMesh).count : 1;
    tally.set(key, t);
    original(...a);
  };
  // Tampons renvoyés au GPU : nom et octets par image.
  const backend = (renderer as unknown as { backend: { updateBinding: (b: { name: string; buffer?: { byteLength: number } }) => void } }).backend;
  const upload = backend.updateBinding.bind(backend);
  const sent = new Map<string, { n: number; bytes: number }>();
  backend.updateBinding = (b) => {
    const key = b.name.replace(/_\d+$/, '');
    const e = sent.get(key) ?? { n: 0, bytes: 0 };
    e.n++;
    e.bytes += b.buffer?.byteLength ?? 0;
    sent.set(key, e);
    upload(b);
  };
  await roll(2);
  const frames = Math.max(1, drawn);
  renderer.render = originalRender;
  renderer.renderObject = original;
  backend.updateBinding = upload;
  const uploads = [...sent.entries()].map(([name, e]) => ({ name, perFrame: Math.round(e.n / frames), kioPerFrame: Math.round(e.bytes / frames / 1024) })).sort((a, b) => b.kioPerFrame - a.kioPerFrame).slice(0, 12);
  const rows = [...tally.entries()]
    .map(([part, t]) => ({ part, view: Math.round(t.view / frames), shadow: Math.round(t.shadow / frames), instances: Math.round(t.instances / frames), ktris: Math.round(t.tris / frames / 1000) }))
    .sort((a, b) => b.view + b.shadow - (a.view + a.shadow));
  const detail = [...objects.entries()].map(([k, n]) => `${k} x${Math.round((n / frames) * 10) / 10}`).sort();
  (window as unknown as { __bench: unknown }).__bench = { backend: view.backend, frames, draws: rows, ...(detail.length ? { detail } : {}), uploads };
  document.title = 'done';
  await new Promise(() => {});
}
// `hitches=1` : pendant `seconds`, pour chaque image de plus de 100 ms, les fonctions du moteur où le temps est passé
// (durées inclusives : une fonction compte aussi ce qu'elle appelle). `hitches=40` : le seuil en ms (défaut 100).
if (params.has('hitches')) {
  const r = (view as unknown as { renderer: Record<string, object> }).renderer;
  const acc = new Map<string, number>();
  const wrap = (label: string, target: object | undefined) => {
    if (!target) return;
    const seen = new Set<string>();
    for (let p = Object.getPrototypeOf(target); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
      for (const k of Object.getOwnPropertyNames(p)) {
        const d = Object.getOwnPropertyDescriptor(p, k);
        if (seen.has(k) || k === 'constructor' || !d || typeof d.value !== 'function') continue;
        seen.add(k);
        // La fonction que porte l'objet, qui peut déjà être remplacée (`keepInstancesOnGpu`) : repartir de celle de la
        // classe annulait ce remplacement, et inventait des compilations.
        const fn = (target as Record<string, unknown>)[k] as (...a: unknown[]) => unknown;
        const key = `${label}.${k}`;
        (target as Record<string, unknown>)[k] = function (this: unknown, ...a: unknown[]) {
          const t = performance.now();
          try {
            return fn.apply(this, a);
          } finally {
            acc.set(key, (acc.get(key) ?? 0) + performance.now() - t);
          }
        };
      }
    }
  };
  wrap('backend', r.backend);
  // Les objets dont l'état de nœuds se construit pendant l'image (premier dessin) : ce qu'ils sont, pour les images lentes.
  const built: string[] = [];
  const nodes = r._nodes as unknown as { getForRender: (o: { object: { name?: string; type?: string; count?: number; userData?: Record<string, unknown>; parent?: { name?: string } | null; geometry?: { attributes?: { position?: { count: number } } } } }) => unknown };
  const getForRender = nodes.getForRender;
  nodes.getForRender = function (this: unknown, o) {
    const t = performance.now();
    try {
      return getForRender.call(this, o);
    } finally {
      const ms = performance.now() - t;
      if (ms > 2) {
        const ob = o.object;
        built.push(`${ob.type}${ob.name ? ' ' + ob.name : ''}${ob.parent?.name ? ' < ' + ob.parent.name : ''} ${ob.geometry?.attributes?.position?.count ?? '?'}v${ob.count !== undefined ? " ×" + ob.count : ""} latent=${ob.userData?.latentLot ? 1 : 0} ${ms.toFixed(0)}ms`);
      }
    }
  };
  for (const k of ['_nodes', '_pipelines', '_textures', '_bindings', '_geometries', '_objects', '_renderLists']) wrap(k.slice(1), r[k]);
  const hitchMs = Number(params.get('hitches')) > 1 ? Number(params.get('hitches')) : 100;
  const hitches: { ms: number; at: string; top: string[]; built: string[] }[] = [];
  blocking.length = 0;
  const t0h = performance.now();
  let last = performance.now();
  const end = last + seconds * 1000;
  await new Promise<void>((resolve) => {
    const step = (now: number) => {
      const dt = now - last;
      last = now;
      if (dt > hitchMs) {
        const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${Math.round(v)}`);
        hitches.push({ ms: Math.round(dt), at: `${((now - t0h) / 1000).toFixed(1)} s, ${Math.round(d)} m`, top, built: built.slice(0, 8) });
      }
      built.length = 0;
      acc.clear();
      ride(Math.min(dt, 100) / 1000);
      if (now < end) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
  (window as unknown as { __bench: unknown }).__bench = { backend: view.backend, longTasks, hitches, blockingPipelines: blocking };
  document.title = 'done';
  await new Promise(() => {});
}
stats.length = 0;
longTasks.length = 0;
for (const v of Object.values(cpu)) v.length = 0;
document.title = 'rolling'; // le banc peut lancer son profil
slow.length = 0;
blocking.length = 0;
t0 = performance.now();
const frames = await roll(seconds);

const sorted = [...frames].sort((a, b) => a - b);
// Les écarts entre images fabriquées pendant la mesure (les `frames.length` derniers rafraîchissements) : `uneven`, la
// part qui s'écarte de plus de 5 ms de l'écart médian, est ce que l'œil lit comme des à-coups.
const measuredFrom = performance.now() - frames.reduce((a, b) => a + b, 0);
const gaps = shown.slice(1).map((v, i) => v - shown[i]!).filter((_, i) => shown[i]! >= measuredFrom);
const median = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0;
const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]!;
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const pct = (v: number[], p: number) => {
  const s = [...v].sort((a, b) => a - b);
  return Math.round((s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0) * 10) / 10;
};
(window as unknown as { __bench: unknown }).__bench = {
  backend: view.backend,
  ...startup,
  // Les repères du lancement (ms depuis l'ouverture de la page) : où va le temps avant la première image.
  marks: Object.fromEntries(performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)])),
  distanceM: Math.round(d - from),
  frames: frames.length,
  fps: Math.round((1000 / mean(frames)) * 10) / 10,
  p50: at(0.5),
  p95: at(0.95),
  p99: at(0.99),
  max: sorted[sorted.length - 1],
  over33: frames.filter((f) => f > 33.4).length,
  over50: frames.filter((f) => f > 50).length,
  shownFps: Math.round((10_000 * gaps.length) / gaps.reduce((a, b) => a + b, 0)) / 10,
  shown50: Math.round(median * 10) / 10,
  shownMax: Math.round(Math.max(0, ...gaps)),
  uneven: Math.round((1000 * gaps.filter((g) => Math.abs(g - median) > 5).length) / Math.max(1, gaps.length)) / 10,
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
  resolutionChanges,
  blockingPipelines: blocking,
  /** Fin de la préparation des programmes restants, après l'ouverture de la page ; -1 : pas finie. */
  restMs: Math.round(mark('ride:rest') || -1),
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
