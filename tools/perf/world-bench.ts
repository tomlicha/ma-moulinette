/**
 * Banc du calcul du monde hors navigateur (Node) : ce qui coûte au chargement derrière le garage et en roulant, sans GPU.
 * Chaque mesure rend aussi une empreinte du résultat : une optimisation ne doit pas la changer.
 *
 *   node --experimental-transform-types --no-warnings --import ./tools/ts-resolve.mjs tools/perf/world-bench.ts [passages]
 */
import '../test-setup-terrain.ts'; // le relief des régions, lu sur disque
import { COL_DES_ERABLES } from '../../src/domain/course/courses/col-des-erables.ts';
import { christmasLayout } from '../../src/render/world/christmas-layout.ts';
import { WorldLayout } from '../../src/render/world/world-layout.ts';

const passes = Number(process.argv[2] ?? 3);
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
/** Empreinte d'une suite de nombres (FNV-1a sur leurs valeurs arrondies au millimètre). */
function fingerprint(values: Iterable<number>): string {
  let h = 2166136261;
  for (const v of values) {
    h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
function time<T>(f: () => T): [number, T] {
  const t = performance.now();
  const r = f();
  return [performance.now() - t, r];
}

const [layoutMs, layout] = time(() => new WorldLayout(COL_DES_ERABLES));
console.log(`WorldLayout : ${layoutMs.toFixed(0)} ms`);

// Points de requête : le long des routes, à 0, 30, 90 et 200 m de l'axe, comme le terrain, le décor et le sol.
const points: [number, number][] = [];
for (const e of layout.edges) {
  for (let s = 0; s < e.lengthM; s += 37) {
    const p = e.pointAt(s);
    for (const d of [0, 30, 90, 200]) points.push([p.x + d * 0.8, p.z + d * 0.6]);
  }
}
console.log(`${points.length} points de requête`);

const nearest: number[] = [];
const nearestTimes: number[] = [];
for (let r = 0; r < passes; r++) {
  const [ms] = time(() => {
    nearest.length = 0;
    for (const [x, z] of points) {
      const h = layout.nearestRoad(x, z);
      nearest.push(h.dist, h.alt, h.edge, h.s, h.own ?? 0, h.nx ?? 0, h.nz ?? 0);
    }
  });
  nearestTimes.push(ms);
}
console.log(`nearestRoad : ${median(nearestTimes).toFixed(0)} ms (${((median(nearestTimes) * 1000) / points.length).toFixed(2)} µs/appel)  empreinte ${fingerprint(nearest.map((v) => (Number.isFinite(v) ? v : 1e9)))}`);

const ground: number[] = [];
const groundTimes: number[] = [];
for (let r = 0; r < passes; r++) {
  const [ms] = time(() => {
    ground.length = 0;
    for (const [x, z] of points) ground.push(layout.groundY(x, z));
  });
  groundTimes.push(ms);
}
console.log(`groundY : ${median(groundTimes).toFixed(0)} ms (${((median(groundTimes) * 1000) / points.length).toFixed(2)} µs/appel)  empreinte ${fingerprint(ground)}`);

const xmasTimes: number[] = [];
let xmas = christmasLayout(layout);
for (let r = 0; r < passes; r++) {
  const [ms, out] = time(() => christmasLayout(layout));
  xmasTimes.push(ms);
  xmas = out;
}
const spots = [xmas.trees, xmas.canes, xmas.snowmen, xmas.gifts].flat();
console.log(
  `christmasLayout : ${median(xmasTimes).toFixed(0)} ms  ${xmas.trees.length} sapins, ${xmas.canes.length} sucres d'orge, ${xmas.snowmen.length} bonshommes, ${xmas.gifts.length} cadeaux, ${xmas.garlands.length} guirlandes  empreinte ${fingerprint(spots.flatMap((s) => [s.x, s.y, s.z, s.yaw, s.scale]).concat(xmas.garlands.flatMap((g) => [g.a.x, g.a.z, g.b.x, g.b.z, g.y])))}`,
);
