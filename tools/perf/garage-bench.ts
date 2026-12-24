/**
 * Banc du garage de l'accueil : la vraie `GarageView`, menée par le vrai metteur en scène, sur des gestes rejoués à pas
 * fixe (1/60 s par image). Piloté par `run-bench.mjs` avec `PAGE=garage-bench` (voir README) ; résultat dans `window.__bench`.
 *
 * Mesure le démarrage (création, contenu peint, précompilation, première image, suite préparée) puis, pour chaque geste,
 * le temps processeur de `show`, celui de l'image entière, les appels de dessin, les triangles et les tâches longues.
 *
 * Paramètres d'URL : `webgl` (force WebGL2), `frames` (images par geste, défaut 240), `scene=repos` (sans les amis), `pied`,
 * `course` et `name` (l'affiche).
 */
import { GarageDirector, type GarageFrame } from '../../src/domain/garage/director';
import { showcaseOf } from '../../src/domain/garage/showcase';
import { CHALLENGES } from '../../src/domain/progress/challenges/challenges';
import { GarageView } from '../../src/render/garage/garage-view';

const params = new URLSearchParams(location.search);
const FRAMES = Number(params.get('frames') ?? 240);
if (params.has('webgl')) Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true });
if (params.has('webgl')) delete (Navigator.prototype as unknown as { gpu?: unknown }).gpu;

const longTasks: { at: number; ms: number }[] = [];
new PerformanceObserver((l) => {
  for (const e of l.getEntries()) longTasks.push({ at: e.startTime, ms: e.duration });
}).observe({ type: 'longtask', buffered: true });

const canvas = document.getElementById('view') as HTMLCanvasElement;
const round = (v: number) => Math.round(v * 100) / 100;
const quantile = (v: number[], q: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))] ?? 0;
const frame = () => new Promise<number>((ok) => requestAnimationFrame(ok));

const startup: Record<string, number> = {};
let mark = performance.now();
const step = (name: string) => {
  const now = performance.now();
  startup[name] = round(now - mark);
  mark = now;
};
const began = mark;
const view = await GarageView.create(canvas);
step('create');
view.resize(innerWidth, innerHeight);
const board = {
  title: 'Sweet spot 3 × 12',
  sub: '55 min · 62 TSS',
  frame: { w: 300, h: 100 },
  ftpY: 30,
  shapes: Array.from({ length: 9 }, (_, k) => ({ d: `M${k * 33} 100V${k % 2 ? 35 : 70}h30V100Z`, zone: k % 2 ? 'z4' : 'z2' })),
};
view.setBoardContent('wo', board);
const profile = Array.from({ length: 48 }, (_, k) => Math.max(0, Math.sin(k / 9)) * 0.9);
await view.setPoster({ courseId: params.get('course') ?? 'col', name: params.get('name') ?? 'Col des Érables', stats: '12,4 km · 410 m', profile });
view.setScreen({ from: [{ color: '#1d4ed8', on: false }], to: [{ color: '#FC5200', on: true }] });
view.setItems({ trainer: true, hr: true, footpod: true, treadmill: true });
// La vitrine : huit défis réussis (un légendaire, deux rares, cinq ordinaires), comme l'étagère d'avant.
const quota = { legendary: 1, rare: 2, common: 5 };
view.setShowcase(
  showcaseOf(CHALLENGES.map((challenge) => ({ challenge, value: 0, hinted: false, done: quota[challenge.rarity]-- > 0 }))),
);
step('content');
await view.prepare();
step('prepare');
const director = new GarageDirector();
director.setBoard('wo');
view.show(director.update(0), 0);
await view.presented();
await frame();
await frame();
step('firstFrame');
startup.total = round(performance.now() - began);
// Comme l'application, qui prépare la suite après la première image (`warm`).
const warmFrom = performance.now();
await view.warm?.();
startup.warm = round(performance.now() - warmFrom);
startup.warmLongest = round(Math.max(0, ...longTasks.filter((x) => x.at >= warmFrom).map((x) => x.ms)));

const inner = view as unknown as { renderer: { info: { render: { drawCalls: number; frameCalls?: number; triangles: number } } } };

/**
 * Un geste, image par image. Chaque image attend que la puce ait fini la précédente (`presented`) : enchaînées sans
 * limite, elles s'empilent et le temps processeur mesuré devient celui de l'attente, qui apparaît ou non selon le
 * moment. `cpu` : `show` seul ; `image` : jusqu'à la puce libre (en WebGL2, qui ne le dit pas, égal à `cpu`).
 */
async function measure(act: () => void, frames = FRAMES) {
  act();
  const cpu: number[] = [];
  const full: number[] = [];
  const draws: number[] = [];
  const tris: number[] = [];
  const from = performance.now();
  for (let k = 0; k < frames; k++) {
    await frame();
    const f: GarageFrame = director.update(1 / 60);
    const t = performance.now();
    view.show(f, 1 / 60);
    cpu.push(performance.now() - t);
    draws.push(inner.renderer.info.render.drawCalls);
    tris.push(inner.renderer.info.render.triangles);
    await view.presented();
    full.push(performance.now() - t);
  }
  const tasks = longTasks.filter((x) => x.at >= from);
  return {
    cpu50: round(quantile(cpu, 0.5)),
    cpu95: round(quantile(cpu, 0.95)),
    cpuMax: round(quantile(cpu, 1)),
    image50: round(quantile(full, 0.5)),
    image95: round(quantile(full, 0.95)),
    imageMax: round(quantile(full, 1)),
    draws: quantile(draws, 0.5),
    triangles: quantile(tris, 0.5),
    longTasks: tasks.length,
    longTaskMax: round(Math.max(0, ...tasks.map((x) => x.ms))),
  };
}

const census: Record<string, number> = {};
const seen = view as unknown as { room: { root: { traverseVisible(f: (o: { isMesh?: boolean }) => void): void } } };
seen.room.root.traverseVisible((o) => o.isMesh && (census.maillagesPiece = (census.maillagesPiece ?? 0) + 1));
document.title = 'rolling';
const scenes: Record<string, Awaited<ReturnType<typeof measure>>> = {};
scenes.repos = await measure(() => {});
scenes.marche = await measure(() => director.visit('wardrobe'));
scenes.ecriture = await measure(() => director.write('autre'));
// `pied` : le premier ami court (son modèle se charge et se compile pendant le geste).
const friends = [true, false, true].map((riding, slot) => ({ slot, riding, name: `Ami ${slot + 1}`, sport: params.has('pied') && slot === 0 ? ('run' as const) : ('bike' as const), outfit: {} }));
if (params.get('scene') !== 'repos') scenes.porte = await measure(() => view.setFriends(friends));

const result = { startup, scenes, census };
(window as unknown as { __bench: unknown }).__bench = {
  ...result,
  report: [`démarrage ${JSON.stringify(startup)}`, JSON.stringify(census), ...Object.entries(scenes).map(([k, v]) => `${k.padEnd(9)} ${JSON.stringify(v)}`)],
};
document.title = 'done';
