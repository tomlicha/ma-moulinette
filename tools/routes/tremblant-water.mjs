// Les lacs autour du parcours de Mont-Tremblant (docs/design/vraies-routes.md, « Eau »), relevés dans OpenStreetMap :
// contour (chemin ou multipolygone `natural=water`), niveau lu sur le relief MRDEM déjà mesuré (le fond plat du lac).
//
//   node tools/routes/tremblant-water.mjs
//
// Écrit src/domain/course/courses/tremblant-water-data.ts. © les contributeurs d'OpenStreetMap (ODbL) ; relief
// Ressources naturelles Canada (Licence du gouvernement ouvert – Canada).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { undelta } from '../../src/domain/course/courses/alpe-dhuez-data.ts';
import { REAL_LANDMARKS } from '../../src/domain/course/courses/landmarks-data.ts';
import { TREMBLANT_ROADS } from '../../src/domain/course/courses/tremblant-data.ts';
import { TREMBLANT_TERRAIN } from '../../src/domain/course/courses/tremblant-terrain.ts';
import { REGIONS, frameOf, lengthOf, overpass, project } from './landmarks-lib.mjs';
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

/** Douglas-Peucker sur un anneau, moitié par moitié (une corde de longueur nulle ne simplifierait rien). */
function simplifyRing(ring, tol) {
  const half = Math.floor(ring.length / 2);
  return [...simplify(ring.slice(0, half + 1), tol).slice(0, -1), ...simplify([...ring.slice(half), ring[0]], tol).slice(0, -1)];
}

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
    // Un grand lac, vu de loin, se contente d'un contour plus grossier.
    const tol = area(ring) > 1_000_000 ? 2 * SIMPLIFY_M : SIMPLIFY_M;
    const shore = simplifyRing(ring, tol).map(([x, z]) => [Math.round(x), Math.round(z)]);
    console.log(`  ${(name || '(sans nom)').padEnd(28)} ${(area(ring) / 1e4).toFixed(0).padStart(5)} ha  ${level.toFixed(1)} m  route à ${near.toFixed(0)} m  ${shore.length} points  ${el.type}/${el.id}`);
    lakes.push({ id: `${el.type}-${el.id}`, osm: `${el.type}/${el.id}`, name, level: Math.round(level * 10) / 10, shore });
  }
}
lakes.sort((a, b) => b.shore.length - a.shore.length);

/* ---------- Rivières sous les ponts ---------- */
// Sous chaque pont (relevé par tools/routes/landmarks.mjs), le bout de rivière qui passe : le plan d'eau OSM que la route
// franchit, découpé dans un carré de `RIVER_HALF_M` autour du pont ; à défaut, le cours d'eau (ligne) élargi à sa
// largeur. Niveau : celui du relief, au plus `UNDER_DECK_M` sous le tablier.
const RIVER_HALF_M = 220;
const UNDER_DECK_M = 4;
const WIDTH_M = { river: 14, stream: 5, canal: 8 };

/** Polygone `ring` découpé par le carré de centre `c` et de demi-côté `h` (Sutherland-Hodgman). */
function clipSquare(ring, c, h) {
  let out = ring;
  const keep = [(p) => p[0] >= c[0] - h, (p) => p[0] <= c[0] + h, (p) => p[1] >= c[1] - h, (p) => p[1] <= c[1] + h];
  const cut = [
    (a, b) => (c[0] - h - a[0]) / (b[0] - a[0]),
    (a, b) => (c[0] + h - a[0]) / (b[0] - a[0]),
    (a, b) => (c[1] - h - a[1]) / (b[1] - a[1]),
    (a, b) => (c[1] + h - a[1]) / (b[1] - a[1]),
  ];
  for (let k = 0; k < 4 && out.length; k++) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const a = input[(i + input.length - 1) % input.length];
      const b = input[i];
      const at = () => {
        const t = cut[k](a, b);
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      };
      if (keep[k](b)) {
        if (!keep[k](a)) out.push(at());
        out.push(b);
      } else if (keep[k](a)) out.push(at());
    }
  }
  return out;
}

/** Une ligne élargie de `w` m : le bord gauche, puis le bord droit à rebours. */
function buffer(line, w) {
  const normal = (k) => {
    const a = line[Math.max(0, k - 1)];
    const b = line[Math.min(line.length - 1, k + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
  };
  const left = line.map((p, k) => [p[0] + (normal(k)[0] * w) / 2, p[1] + (normal(k)[1] * w) / 2]);
  const right = line.map((p, k) => [p[0] - (normal(k)[0] * w) / 2, p[1] - (normal(k)[1] * w) / 2]);
  return [...left, ...right.reverse()];
}

/** Point du tracé `line` à l'abscisse `s`. */
function pointAt(line, s) {
  let acc = 0;
  for (let i = 1; i < line.length; i++) {
    const len = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    if (acc + len >= s && len > 0) {
      const t = (s - acc) / len;
      return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t];
    }
    acc += len;
  }
  return line[line.length - 1];
}

/** Altitude mesurée de la route `road` à l'abscisse `s` (altitudes à intervalles égaux du premier point au dernier). */
function roadAlt(road, s) {
  const alts = undelta(TREMBLANT_ROADS[road].alts);
  const f = Math.min(Math.max(s / lengthOf(region.roads[road]), 0), 1) * (alts.length - 1);
  const i = Math.min(Math.floor(f), alts.length - 2);
  return alts[i] + (alts[i + 1] - alts[i]) * (f - i);
}

const rivers = [];
for (const [k, b] of REAL_LANDMARKS.tremblant.bridges.entries()) {
  const line = region.roads[b.road];
  const mid = pointAt(line, (b.from + b.to) / 2);
  const deckPts = [];
  for (let s = b.from; s <= b.to; s += 5) deckPts.push(pointAt(line, s));
  const [lat, lon] = toLatLon(mid).map((v) => v.toFixed(6));
  const near = await overpass(
    `(way(around:${RIVER_HALF_M},${lat},${lon})["natural"="water"];relation(around:${RIVER_HALF_M},${lat},${lon})["natural"="water"];way(around:80,${lat},${lon})["waterway"~"^(river|stream|canal)$"];);out geom;`,
  );
  let piece = null;
  let what = '';
  for (const el of near.filter((e) => e.tags?.natural === 'water')) {
    const raw = el.type === 'way' ? [el.geometry.map((g) => [g.lat, g.lon])] : rings(el.members ?? []);
    for (const ringLL of raw) {
      const clipped = clipSquare(ringLL.map(([la, lo]) => toLocal([lo, la])), mid, RIVER_HALF_M);
      if (clipped.length >= 3 && deckPts.some((p) => inside(clipped, p[0], p[1]))) {
        piece = clipped;
        what = `${el.tags.name ?? el.tags.water ?? 'eau'} (${el.type}/${el.id})`;
      }
    }
  }
  if (!piece) {
    // Pas de plan d'eau sous le tablier : le cours d'eau le plus proche du milieu du pont, élargi.
    let best = null;
    let bd = Infinity;
    for (const w of near.filter((e) => e.tags?.waterway && e.geometry)) {
      const l = w.geometry.map((g) => toLocal([g.lon, g.lat]));
      const d = project(l, mid).dist;
      if (d < bd) [bd, best] = [d, { w, l }];
    }
    if (best) {
      const width = Number.parseFloat(best.w.tags.width) || WIDTH_M[best.w.tags.waterway] || 5;
      piece = clipSquare(buffer(best.l, width), mid, RIVER_HALF_M);
      what = `${best.w.tags.name ?? best.w.tags.waterway} élargi à ${width} m (way/${best.w.id})`;
    }
  }
  if (!piece || piece.length < 3) {
    console.log(`  pont ${b.road} ${b.from} m : pas d'eau dessous dans OSM`);
    continue;
  }
  const deck = Math.min(roadAlt(b.road, b.from), roadAlt(b.road, b.to));
  const alts = piece.map((p) => demAt(p[0], p[1])).filter((a) => a !== undefined).sort((x, y) => x - y);
  const dem = alts.length ? alts[Math.floor(alts.length / 4)] : deck - UNDER_DECK_M;
  const level = Math.min(dem, deck - UNDER_DECK_M);
  const shore = simplifyRing(piece, 3).map(([x, z]) => [Math.round(x), Math.round(z)]);
  console.log(`  pont ${b.road.padEnd(8)} ${String(b.from).padStart(6)} m : ${what}, niveau ${level.toFixed(1)} m (tablier ${deck.toFixed(1)}, relief ${dem.toFixed(1)}), ${shore.length} points`);
  rivers.push({ id: `riviere-${k}`, name: /Diable/.test(what) ? 'Rivière du Diable' : 'Rivière', level: Math.round(level * 10) / 10, shore, osm: what });
}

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

/** Les bouts de rivière sous les ponts (WaterDef de genre river). */
export const TREMBLANT_RIVERS: MeasuredLake[] = [
${rivers.map((l) => `  // ${l.osm}\n  { id: ${q(l.id)}, name: ${q(l.name)}, level: ${l.level}, shore: [${l.shore.map((p) => `[${p[0]}, ${p[1]}]`).join(', ')}] },`).join('\n')}
];

export const TREMBLANT_LAKES: MeasuredLake[] = [
${lakes.map((l) => `  // ${l.osm}\n  { id: ${q(l.id)}, name: ${q(l.name)}, level: ${l.level}, shore: [${l.shore.map((p) => `[${p[0]}, ${p[1]}]`).join(', ')}] },`).join('\n')}
];
`,
);
console.log(`\n${lakes.length} lacs, ${rivers.length} rivières — écrit ${OUT}`);
