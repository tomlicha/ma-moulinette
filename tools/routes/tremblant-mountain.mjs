// Le mont Tremblant vu de la route (docs/design/vraies-routes.md, « La montagne ») : ses pistes de ski et ses remontées
// mécaniques, relevées dans OpenStreetMap.
//
//   node tools/routes/tremblant-mountain.mjs
//
// Écrit src/domain/course/courses/tremblant-mountain-data.ts (chargé avec la vue 3D seulement, pas au lancement).
// © les contributeurs d'OpenStreetMap (ODbL).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REGIONS, frameOf, overpass } from './landmarks-lib.mjs';
import { simplify } from './measured-roads.mjs';

const OUT = fileURLToPath(new URL('../../src/domain/course/courses/tremblant-mountain-data.ts', import.meta.url));
/** La station et son domaine skiable (sud, ouest, nord, est). */
const BOX = '46.18,-74.66,46.25,-74.55';
/** Simplification des tracés, en m. */
const SIMPLIFY_M = 8;
/** Remontées gardées : les télécabines et les télésièges (pas les tapis ni les tyroliennes). */
const LIFTS = /^(gondola|chair_lift|cable_car|mixed_lift)$/;
/** Largeur d'une piste sans `width`, selon sa difficulté, en m. */
const WIDTH_M = { novice: 25, easy: 30, intermediate: 35, advanced: 30, expert: 25, freeride: 20 };

const { toLocal } = frameOf(REGIONS.tremblant);
const els = await overpass(`(way["piste:type"="downhill"](${BOX});way["aerialway"](${BOX});node["aerialway"="pylon"](${BOX}););out geom;`);
const pylonIds = new Set(els.filter((e) => e.type === 'node').map((e) => e.id));
const local = (g) => toLocal([g.lon, g.lat]).map((v) => Math.round(v));

const pistes = els
  .filter((e) => e.type === 'way' && e.tags['piste:type'] === 'downhill' && e.geometry?.length >= 2)
  .map((e) => ({
    line: simplify(e.geometry.map(local), SIMPLIFY_M),
    width: Number.parseFloat(e.tags.width) || WIDTH_M[e.tags['piste:difficulty']] || 30,
  }));

const lifts = els
  .filter((e) => e.type === 'way' && LIFTS.test(e.tags.aerialway ?? '') && e.geometry?.length >= 2)
  .map((e) => ({
    name: e.tags.name ?? '',
    kind: e.tags.aerialway === 'gondola' || e.tags.aerialway === 'cable_car' ? 'gondola' : 'chair',
    // Les pylônes : les nœuds `aerialway=pylon` du câble (ses deux bouts sont les gares).
    line: e.geometry.map(local),
    pylons: e.nodes.map((id, k) => (pylonIds.has(id) ? k : -1)).filter((k) => k >= 0),
  }));

const pts = (line) => `[${line.map(([x, z]) => `${x},${z}`).join(',')}]`;
console.log(`${pistes.length} pistes (${pistes.reduce((n, p) => n + p.line.length, 0)} points), ${lifts.length} remontées :`);
for (const l of lifts) console.log(`  ${l.kind.padEnd(8)} ${l.name} — ${l.line.length} points, ${l.pylons.length} pylônes`);

const q = (s) => `'${s.replace(/'/g, '’')}'`;
writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/tremblant-mountain.mjs : ne pas modifier à la main. © les contributeurs d'OpenStreetMap
// (ODbL). Coordonnées dans le plan local de Mont-Tremblant (x vers l'est, z vers le sud, en m ; origine à la station).

/** Une piste de ski : son tracé (x, z à plat, à la suite) et sa largeur, en m. */
export interface MeasuredPiste {
  line: number[];
  width: number;
}

/** Une remontée : télécabine ou télésiège, son câble (x, z à plat) et le rang de ses pylônes dans le câble. */
export interface MeasuredLift {
  name: string;
  kind: 'gondola' | 'chair';
  line: number[];
  pylons: number[];
}

export const TREMBLANT_PISTES: MeasuredPiste[] = [
${pistes.map((p) => `  { line: ${pts(p.line)}, width: ${p.width} },`).join('\n')}
];

export const TREMBLANT_LIFTS: MeasuredLift[] = [
${lifts.map((l) => `  { name: ${q(l.name)}, kind: ${q(l.kind)}, line: ${pts(l.line)}, pylons: [${l.pylons.join(',')}] },`).join('\n')}
];
`,
);
console.log(`Écrit ${OUT}`);
