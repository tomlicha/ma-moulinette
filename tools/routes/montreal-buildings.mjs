// Les immeubles au bord des rues urbaines du circuit de Montréal (docs/superpowers/specs/2026-12-17-montreal-ville-design.md),
// relevés dans OpenStreetMap : chaque bâtiment à moins de `NEAR_M` d'une route, ramené au rectangle orienté qui
// l'enveloppe au plus juste, avec sa hauteur (hauteur ou étages d'OSM) et la couleur de son mur s'il en a une.
//
//   node tools/routes/montreal-buildings.mjs
//
// Écrit src/domain/course/courses/montreal-buildings-data.ts (chargé avec la vue 3D seulement). © les contributeurs
// d'OpenStreetMap (ODbL). Même chaîne que tremblant-buildings.mjs ; la côte Camillien-Houde, dans le parc du mont Royal,
// n'est balayée qu'au-delà de son tronçon boisé (`PARK_END_M`) : la forêt reste sans immeubles.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { minRect } from './buildings-lib.mjs';
import { REGIONS, frameOf, overpass, project } from './landmarks-lib.mjs';
import { resample, wait } from './measured-roads.mjs';

const OUT = fileURLToPath(new URL('../../src/domain/course/courses/montreal-buildings-data.ts', import.meta.url));
/** Les immeubles plus loin de la route ne se voient pas, ou à peine, en m. */
const NEAR_M = Number(process.env.NEAR_M ?? 80);
/** Le bord d'un bâtiment reste au moins à cette distance de l'axe de la route (la chaussée lissée bouge un peu), en m. */
const CLEAR_M = 7;
/** Plus petit et plus grand bâtiment gardé (un cabanon, un îlot entier), en m². */
const MIN_AREA_M2 = 40;
const MAX_AREA_M2 = 20_000;
/** Hauteur d'un étage, et nombre d'étages d'un bâtiment sans hauteur connue (Montréal : des plex de trois étages). */
const LEVEL_M = 3.2;
const DEFAULT_LEVELS = 3;
/** Fin du tronçon boisé de la côte Camillien-Houde (`landmarks-data.ts`), en m : au-delà, la ville. */
const PARK_END_M = 2980;
/** Aire au-delà de laquelle un bâtiment est un grand corps à toit plat, en m². */
const BIG_M2 = 400;

const region = REGIONS.montreal;
const { toLatLon, toLocal } = frameOf(region);
const roads = Object.values(region.roads);

/** Les types qui ont un toit plat. */
const FLAT_TYPE = /^(apartments|commercial|retail|office|university|college|school|hospital|industrial|warehouse|church|civic|public|hotel|garage|garages)$/;

/** Code du mur : 0 brique rouge, 1 pierre grise, 2 béton, 3 brique jaune, -1 inconnu. */
function wallCode(tags) {
  const colour = (tags['building:colour'] ?? '').toLowerCase();
  const material = (tags['building:material'] ?? '').toLowerCase();
  if (/yellow|beige|cream/.test(colour)) return 3;
  if (/red|brown|maroon|orange|#[ab-f][0-9a-f]{1}[0-6]/.test(colour) || material === 'brick') return 0;
  if (/stone|limestone|sandstone|granite/.test(material) || /grey|gray|silver/.test(colour)) return 1;
  if (material === 'concrete' || material === 'glass' || material === 'metal' || /white|black/.test(colour)) return 2;
  return -1;
}

/** Les points de la route à relever : pour Camillien-Houde, ceux d'après la forêt. */
function sweep(name, line) {
  const pts = resample(line, 80);
  if (name !== 'camillien') return pts;
  let s = 0;
  return pts.filter((p, i) => {
    if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    return s >= PARK_END_M - NEAR_M;
  });
}

const out = [];
const seen = new Set();
for (const [name, line] of Object.entries(region.roads)) {
  const pts = sweep(name, line);
  for (let i = 0; i < pts.length; i += 40) {
    const chunk = pts.slice(i, i + 41);
    if (chunk.length < 2) continue;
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
      // Aucun immeuble dans la forêt de la côte Camillien-Houde, même s'il touche la zone d'une autre route.
      const camillien = project(region.roads.camillien, [r.x, r.z]);
      if (camillien.s < PARK_END_M && camillien.dist < 60 && Math.min(...Object.entries(region.roads).filter(([n]) => n !== 'camillien').map(([, l]) => project(l, [r.x, r.z]).dist)) >= 60) continue;
      const t = el.tags;
      const levels = Number.parseFloat(t['building:levels']) || 0;
      const height = Math.min(80, Math.max(3, Number.parseFloat(t.height) || (levels ? levels * LEVEL_M + 1 : DEFAULT_LEVELS * LEVEL_M + (r.area > BIG_M2 ? 3 : 0))));
      const flat = r.area > BIG_M2 || FLAT_TYPE.test(t.building) || /flat/.test(t['roof:shape'] ?? '') || levels >= 4;
      out.push({ id: el.id, x: Math.round(r.x), z: Math.round(r.z), w: Math.round(Math.max(3, r.w) * 2) / 2, d: Math.round(Math.max(3, r.d) * 2) / 2, a: Math.round((r.ang * 180) / Math.PI), h: Math.round(height * 2) / 2, flat, wall: wallCode(t), road: name });
    }
    await wait(300);
  }
  console.log(`  ${name} : ${out.filter((b) => b.road === name).length} bâtiments`);
}
console.log(`${out.length} bâtiments`);

// x, z, largeur, profondeur, angle (degrés), hauteur, mur (0 à 3 : couleur relevée ; -1 : au hasard du lieu), plat (1).
const flatList = out.flatMap((b) => [b.x, b.z, Math.min(150, b.w), Math.min(150, b.d), b.a, b.h, b.wall, b.flat ? 1 : 0]);
writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/montreal-buildings.mjs : ne pas modifier à la main. © les contributeurs d'OpenStreetMap
// (ODbL). Plan local de Montréal (x vers l'est, z vers le sud, en m ; origine à la ligne d'arrivée).

/** Champs de chaque bâtiment, à la suite dans \`MONTREAL_BUILDINGS\`. */
export const BUILDING_FIELDS = 8;

/**
 * ${out.length} bâtiments, ${'`'}BUILDING_FIELDS${'`'} nombres chacun : centre x, z ; largeur (le long de l'angle) et profondeur ;
 * angle en degrés ; hauteur des murs, en m ; couleur du mur relevée (0 brique rouge, 1 pierre grise, 2 béton, 3 brique
 * jaune ; -1 : pas relevée) ; toit plat (1) ou à deux pans (0).
 */
export const MONTREAL_BUILDINGS: readonly number[] = [
${flatList.join(',').replace(/((?:[^,]*,){80})/g, '$1\n')}
];
`,
);
console.log(`Écrit ${OUT}`);
