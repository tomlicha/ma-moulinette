// Les maisons et les commerces au bord des routes de Mont-Tremblant (docs/design/vraies-routes.md, « Les bâtiments »),
// relevés dans OpenStreetMap : chaque bâtiment à moins de `NEAR_M` d'une route, ramené au rectangle orienté qui
// l'enveloppe au plus juste, avec sa hauteur (étages ou hauteur d'OSM) et la couleur de son toit s'il en a une.
//
//   node tools/routes/tremblant-buildings.mjs
//
// Écrit src/domain/course/courses/tremblant-buildings-data.ts (chargé avec la vue 3D seulement). © les contributeurs
// d'OpenStreetMap (ODbL).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REGIONS, frameOf, overpass, project } from './landmarks-lib.mjs';
import { resample, wait } from './measured-roads.mjs';

const OUT = fileURLToPath(new URL('../../src/domain/course/courses/tremblant-buildings-data.ts', import.meta.url));
/** Les bâtiments plus loin de la route ne se voient pas, ou à peine, en m. */
const NEAR_M = 160;
/** Le bord d'un bâtiment reste au moins à cette distance de l'axe de la route (la chaussée lissée bouge un peu), en m. */
const CLEAR_M = 7;
/** Plus petit et plus grand bâtiment gardé (un cabanon, un entrepôt), en m². */
const MIN_AREA_M2 = 30;
const MAX_AREA_M2 = 12_000;
/** Hauteur d'un étage, et d'un bâtiment sans étages connus, en m. */
const LEVEL_M = 3;
const DEFAULT_LEVELS = 1.5;

const region = REGIONS.tremblant;
const { toLatLon, toLocal } = frameOf(region);
const roads = Object.values(region.roads);

/** Enveloppe convexe (chaîne monotone). */
function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (const q of p.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Rectangle d'aire minimale qui enveloppe `pts` : centre, côtés `w` (le long de l'angle) et `d`, angle en radians. */
function minRect(pts) {
  const h = hull(pts);
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i];
    const b = h[(i + 1) % h.length];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, z] of h) {
      const u = x * c + z * s;
      const v = -x * s + z * c;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) {
      const um = (u0 + u1) / 2;
      const vm = (v0 + v1) / 2;
      best = { area, x: um * c - vm * s, z: um * s + vm * c, w: u1 - u0, d: v1 - v0, ang };
    }
  }
  return best;
}

const ROOF = {
  red: 0, darkred: 0, maroon: 0, green: 1, darkgreen: 1, grey: 2, gray: 2, darkgrey: 2, black: 2, blue: 3, navy: 3, silver: 4, white: 4, brown: 5,
};

const out = [];
const seen = new Set();
for (const [name, line] of Object.entries(region.roads)) {
  // Par tronçons de route, pour garder les requêtes légères.
  const pts = resample(line, 80);
  for (let i = 0; i < pts.length; i += 40) {
    const chunk = pts.slice(i, i + 41);
    const coords = chunk.map(toLatLon).map(([a, o]) => `${a.toFixed(6)},${o.toFixed(6)}`).join(',');
    const els = await overpass(`way(around:${NEAR_M},${coords})["building"];out tags geom;`);
    for (const el of els) {
      if (seen.has(el.id) || !el.geometry || el.geometry.length < 4) continue;
      seen.add(el.id);
      const poly = el.geometry.map((g) => toLocal([g.lon, g.lat]));
      const r = minRect(poly);
      if (!r || r.area < MIN_AREA_M2 || r.area > MAX_AREA_M2) continue;
      // Les coins du rectangle restent hors de la chaussée.
      const c = Math.cos(r.ang);
      const s = Math.sin(r.ang);
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [r.x + (a * r.w * c) / 2 - (b * r.d * s) / 2, r.z + (a * r.w * s) / 2 + (b * r.d * c) / 2]);
      const near = Math.min(...roads.flatMap((l) => [...corners, [r.x, r.z]].map((p) => project(l, p).dist)));
      if (near < CLEAR_M) continue;
      const t = el.tags;
      const levels = Number.parseFloat(t['building:levels']) || 0;
      const height = Number.parseFloat(t.height) || (levels ? levels * LEVEL_M + 1 : DEFAULT_LEVELS * LEVEL_M + (r.area > 600 ? 1.5 : 0));
      const flat = r.area > 600 || /^(retail|commercial|industrial|warehouse|supermarket|school|hotel|apartments|office|garage|garages)$/.test(t.building) || /flat/.test(t['roof:shape'] ?? '');
      const roof = ROOF[(t['roof:colour'] ?? '').toLowerCase()] ?? -1;
      out.push({ id: el.id, x: Math.round(r.x), z: Math.round(r.z), w: Math.round(r.w * 2) / 2, d: Math.round(r.d * 2) / 2, a: Math.round((r.ang * 180) / Math.PI), h: Math.round(height * 2) / 2, flat, roof, road: name });
    }
    await wait(300);
  }
  console.log(`  ${name} : ${out.filter((b) => b.road === name).length} bâtiments`);
}
console.log(`${out.length} bâtiments`);

// x, z, largeur, profondeur, angle (degrés), hauteur, toit (0 à 5 : couleur relevée ; -1 : au hasard du lieu), plat (1).
const flatList = out.flatMap((b) => [b.x, b.z, b.w, b.d, b.a, b.h, b.roof, b.flat ? 1 : 0]);
writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/tremblant-buildings.mjs : ne pas modifier à la main. © les contributeurs d'OpenStreetMap
// (ODbL). Plan local de Mont-Tremblant (x vers l'est, z vers le sud, en m ; origine à la station).

/** Champs de chaque bâtiment, à la suite dans \`TREMBLANT_BUILDINGS\`. */
export const BUILDING_FIELDS = 8;

/**
 * ${out.length} bâtiments, ${'`'}BUILDING_FIELDS${'`'} nombres chacun : centre x, z ; largeur (le long de l'angle) et profondeur ;
 * angle en degrés ; hauteur des murs, en m ; couleur du toit relevée (0 rouge, 1 vert, 2 gris foncé, 3 bleu, 4 tôle
 * claire, 5 brun ; -1 : pas relevée) ; toit plat (1) ou à deux pans (0).
 */
export const TREMBLANT_BUILDINGS: readonly number[] = [
${flatList.join(',').replace(/((?:[^,]*,){80})/g, '$1\n')}
];
`,
);
console.log(`Écrit ${OUT}`);
