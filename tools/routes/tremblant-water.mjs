// Les lacs autour du parcours de Mont-Tremblant (docs/design/vraies-routes.md, « Eau »), relevés dans OpenStreetMap :
// contour (chemin ou multipolygone `natural=water`), niveau lu sur le relief MRDEM déjà mesuré (le fond plat du lac).
//
//   node tools/routes/tremblant-water.mjs
//
// Écrit src/domain/course/courses/tremblant-water-data.ts. © les contributeurs d'OpenStreetMap (ODbL) ; relief
// Ressources naturelles Canada (Licence du gouvernement ouvert – Canada).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TREMBLANT_TERRAIN } from '../../src/domain/course/courses/tremblant-terrain.ts';
import { REGIONS, frameOf, overpass, project } from './landmarks-lib.mjs';
import { simplify } from './measured-roads.mjs';

const OUT = fileURLToPath(new URL('../../src/domain/course/courses/tremblant-water-data.ts', import.meta.url));
/** Les lacs plus petits ne se voient pas de la route ; jusqu'à `NEAR_M` de la route, on garde dès `MIN_NEAR_AREA_M2`. */
const MIN_AREA_M2 = 150_000;
const MIN_NEAR_AREA_M2 = 40_000;
const NEAR_M = 700;
/** Ni les lacs plus loin de la route que cela : le relief n'y est plus fin. */
const MAX_ROAD_M = 1600;
/** Une route plus près de la rive que cela : le lac est écarté (rivière traversée, berge sous la chaussée). */
const MIN_SHORE_M = 25;
/** Simplification du contour, en m. */
const SIMPLIFY_M = 18;

const region = REGIONS.tremblant;
const { toLocal, toLatLon } = frameOf(region);
const roads = Object.values(region.roads);

// La boîte des routes, élargie.
const pts = roads.flat();
const xs = pts.map((p) => p[0]);
const zs = pts.map((p) => p[1]);
const corners = [
  [Math.min(...xs) - MAX_ROAD_M, Math.min(...zs) - MAX_ROAD_M],
  [Math.max(...xs) + MAX_ROAD_M, Math.max(...zs) + MAX_ROAD_M],
].map(toLatLon);
const box = [
  Math.min(corners[0][0], corners[1][0]),
  Math.min(corners[0][1], corners[1][1]),
  Math.max(corners[0][0], corners[1][0]),
  Math.max(corners[0][1], corners[1][1]),
].map((v) => v.toFixed(5));

const els = await overpass(`(way["natural"="water"](${box.join(',')});relation["natural"="water"](${box.join(',')}););out geom;`);

/** Anneaux fermés d'une relation : ses chemins « outer » mis bout à bout. */
function rings(members) {
  const ways = members.filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => m.geometry.map((g) => [g.lat, g.lon]));
  const out = [];
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  while (ways.length) {
    let ring = ways.shift();
    for (let grown = true; grown && !same(ring[0], ring[ring.length - 1]); ) {
      grown = false;
      for (let i = 0; i < ways.length; i++) {
        const w = ways[i];
        const end = ring[ring.length - 1];
        if (same(w[0], end)) ring = ring.concat(w.slice(1));
        else if (same(w[w.length - 1], end)) ring = ring.concat([...w].reverse().slice(1));
        else continue;
        ways.splice(i, 1);
        grown = true;
        break;
      }
    }
    out.push(ring);
  }
  return out;
}

const area = (ring) => Math.abs(ring.reduce((a, p, i) => { const q = ring[(i + 1) % ring.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

/** Altitude MRDEM en (x, z) local : la grille la plus fine qui couvre le point. */
function demAt(x, z) {
  for (const h of TREMBLANT_TERRAIN) {
    const fx = (x - h.x0) / h.cellM;
    const fz = (z - h.z0) / h.cellM;
    if (fx < 0 || fz < 0 || fx > h.cols - 1 || fz > h.rows - 1) continue;
    const c = Math.min(Math.floor(fx), h.cols - 2);
    const r = Math.min(Math.floor(fz), h.rows - 2);
    const u = fx - c;
    const v = fz - r;
    const a = (i, j) => h.alts[j * h.cols + i];
    return (a(c, r) * (1 - u) + a(c + 1, r) * u) * (1 - v) + (a(c, r + 1) * (1 - u) + a(c + 1, r + 1) * u) * v;
  }
  return undefined;
}

const inside = (ring, x, z) => {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    if (az > z !== bz > z && x < ax + ((z - az) * (bx - ax)) / (bz - az)) odd = !odd;
  }
  return odd;
};

const lakes = [];
for (const el of els) {
  if (el.tags?.water && !/^(lake|pond|reservoir|lagoon|oxbow)$/.test(el.tags.water)) continue;
  const raw = el.type === 'way' ? [el.geometry.map((g) => [g.lat, g.lon])] : rings(el.members ?? []);
  for (const ringLL of raw) {
    const ring = ringLL.map(([lat, lon]) => toLocal([lon, lat]));
    // L'anneau d'OSM se referme sur son premier point : on l'ôte.
    if (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
    if (area(ring) < MIN_NEAR_AREA_M2) continue;
    let near = Infinity;
    for (const line of roads) for (const p of ring) near = Math.min(near, project(line, p).dist);
    // Une route qui coupe le lac (le contour l'entoure) : écarté.
    const crossed = roads.some((line) => line.some((p) => inside(ring, p[0], p[1])));
    if (near > MAX_ROAD_M || (near > NEAR_M && area(ring) < MIN_AREA_M2)) continue;
    const name = el.tags?.name ?? '';
    if (near < MIN_SHORE_M || crossed) {
      console.log(`  écarté (route à ${near.toFixed(0)} m${crossed ? ', dedans' : ''}) : ${name || `${el.type}/${el.id}`}`);
      continue;
    }
    // Niveau : le quart le plus bas des altitudes du relief dans le lac (le fond plat du modèle, sans ses rives).
    const minX = Math.min(...ring.map((p) => p[0]));
    const maxX = Math.max(...ring.map((p) => p[0]));
    const minZ = Math.min(...ring.map((p) => p[1]));
    const maxZ = Math.max(...ring.map((p) => p[1]));
    const alts = [];
    const step = Math.max(25, Math.sqrt(((maxX - minX) * (maxZ - minZ)) / 400));
    for (let x = minX; x <= maxX; x += step) for (let z = minZ; z <= maxZ; z += step) if (inside(ring, x, z)) { const a = demAt(x, z); if (a !== undefined) alts.push(a); }
    if (alts.length < 3) continue;
    alts.sort((a, b) => a - b);
    const level = alts[Math.floor(alts.length / 4)];
    // Douglas-Peucker sur chaque moitié de l'anneau (une corde de longueur nulle ne simplifie rien).
    const half = Math.floor(ring.length / 2);
    // Un grand lac, vu de loin, se contente d'un contour plus grossier.
    const tol = area(ring) > 1_000_000 ? 2 * SIMPLIFY_M : SIMPLIFY_M;
    const shore = [...simplify(ring.slice(0, half + 1), tol).slice(0, -1), ...simplify([...ring.slice(half), ring[0]], tol).slice(0, -1)].map(([x, z]) => [Math.round(x), Math.round(z)]);
    console.log(`  ${(name || '(sans nom)').padEnd(28)} ${(area(ring) / 1e4).toFixed(0).padStart(5)} ha  ${level.toFixed(1)} m  route à ${near.toFixed(0)} m  ${shore.length} points  ${el.type}/${el.id}`);
    lakes.push({ id: `${el.type}-${el.id}`, osm: `${el.type}/${el.id}`, name, level: Math.round(level * 10) / 10, shore });
  }
}
lakes.sort((a, b) => b.shore.length - a.shore.length);

const q = (s) => `'${s.replace(/'/g, '’')}'`;
writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/tremblant-water.mjs : ne pas modifier à la main. © les contributeurs d'OpenStreetMap
// (ODbL) ; niveau lu sur le relief MRDEM, Ressources naturelles Canada (Licence du gouvernement ouvert – Canada).

/** Un lac près des routes de Mont-Tremblant : contour dans le plan local (x vers l'est, z vers le sud, en m), niveau réel. */
export interface MeasuredLake {
  id: string;
  name: string;
  level: number;
  shore: [number, number][];
}

export const TREMBLANT_LAKES: MeasuredLake[] = [
${lakes.map((l) => `  // ${l.osm}\n  { id: ${q(l.id)}, name: ${q(l.name)}, level: ${l.level}, shore: [${l.shore.map((p) => `[${p[0]}, ${p[1]}]`).join(', ')}] },`).join('\n')}
];
`,
);
console.log(`\n${lakes.length} lacs — écrit ${OUT}`);
