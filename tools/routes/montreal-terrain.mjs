// Relief réel autour du circuit du Grand Prix Cycliste de Montréal (docs/design/vraies-routes.md), pour la vue 3D : rien d'inventé.
//
//   npm i --no-save geotiff
//   node tools/routes/montreal-terrain.mjs
//
// Deux grilles d'altitudes du modèle MRDEM de Ressources naturelles Canada (sol nu, maille de 30 m ; Licence du
// gouvernement ouvert – Canada), dans les coordonnées locales de tools/routes/montreal.mjs (origine à la ligne d’arrivée, x
// vers l'est, z vers le sud) :
// - proche : la boîte des routes élargie de 1,5 km, tous les 50 m (le mont Royal est petit et ses flancs raides : à 100 m,
//   la falaise au-dessus de l'avenue du Parc s'arrondirait) ;
// - lointaine : 30 km de côté autour des routes, tous les 250 m (l'île de Montréal, plate, et les Montérégiennes à
//   l'horizon : mont Saint-Bruno, mont Saint-Hilaire).
// Le modèle est celui du sol nu : ni les immeubles ni l'eau du fleuve n'y sont.
//
// Écrit src/domain/course/courses/montreal-terrain.ts, que seule la vue 3D importe (chargée à la demande).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MRDEM_30M, openDem } from './canada-dem.mjs';

const DATA = fileURLToPath(new URL('../../src/domain/course/courses/montreal-data.ts', import.meta.url));
const OUT = fileURLToPath(new URL('../../src/domain/course/courses/montreal-terrain.ts', import.meta.url));

const src = readFileSync(DATA, 'utf8');
const lat0 = Number(/lat: ([\d.-]+)/.exec(src)[1]);
const lon0 = Number(/lon: ([\d.-]+)/.exec(src)[1]);
const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
const ky = 110540;
// Le tracé est en écarts de demi-mètres (voir montreal.mjs) : on refait les coordonnées de toutes les routes.
const series = (body) => {
  let q = 0;
  return body.split(',').map((d) => (q += Number(d)) / 2);
};
let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity];
for (const m of src.matchAll(/x: \[([^\]]*)\],\s*z: \[([^\]]*)\]/g)) {
  const xs = series(m[1]);
  const zs = series(m[2]);
  for (let i = 0; i < xs.length; i++) {
    minX = Math.min(minX, xs[i]);
    maxX = Math.max(maxX, xs[i]);
    minZ = Math.min(minZ, zs[i]);
    maxZ = Math.max(maxZ, zs[i]);
  }
}
console.log(`routes : x de ${minX} à ${maxX}, z de ${minZ} à ${maxZ}`);

async function grid(name, dem, x0, z0, cellM, cols, rows) {
  const pts = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) pts.push([lat0 - (z0 + r * cellM) / ky, lon0 + (x0 + c * cellM) / kx]);
  const alts = await dem.many(pts, name);
  // Trous du modèle : la moyenne des voisins valables.
  for (let i = 0; i < alts.length; i++) {
    if (!Number.isNaN(alts[i])) continue;
    const near = [i - 1, i + 1, i - cols, i + cols].map((k) => alts[k]).filter((v) => v !== undefined && !Number.isNaN(v));
    alts[i] = near.length ? near.reduce((a, b) => a + b, 0) / near.length : 0;
  }
  console.log(`${name} : ${cols} × ${rows}, de ${Math.min(...alts).toFixed(0)} à ${Math.max(...alts).toFixed(0)} m`);
  return { x0, z0, cellM, cols, rows, alts: alts.map((a) => Math.round(a)) };
}

const NEAR_PAD = 1500;
const NEAR_CELL = 50;
const nx0 = Math.floor((minX - NEAR_PAD) / NEAR_CELL) * NEAR_CELL;
const nz0 = Math.floor((minZ - NEAR_PAD) / NEAR_CELL) * NEAR_CELL;
const near = await grid('proche', await openDem(MRDEM_30M, 0), nx0, nz0, NEAR_CELL, Math.ceil((maxX + NEAR_PAD - nx0) / NEAR_CELL) + 1, Math.ceil((maxZ + NEAR_PAD - nz0) / NEAR_CELL) + 1);

const FAR_SIDE = 30000;
const FAR_CELL = 250;
const n = FAR_SIDE / FAR_CELL + 1;
const cx = (minX + maxX) / 2;
const cz = (minZ + maxZ) / 2;
// Le modèle à 120 m (troisième niveau de la COG) : une maille de 250 m n'en demande pas plus.
const far = await grid('lointaine', await openDem(MRDEM_30M, 2), Math.round((cx - FAR_SIDE / 2) / FAR_CELL) * FAR_CELL, Math.round((cz - FAR_SIDE / 2) / FAR_CELL) * FAR_CELL, FAR_CELL, n, n);

const body = (g) => {
  const rows = [];
  for (let r = 0; r < g.rows; r++) rows.push(g.alts.slice(r * g.cols, (r + 1) * g.cols).join(','));
  return `{ x0: ${g.x0}, z0: ${g.z0}, cellM: ${g.cellM}, cols: ${g.cols}, rows: ${g.rows}, alts: [\n${rows.join(',\n')}\n] }`;
};
writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/montreal-terrain.mjs : ne pas modifier à la main.
// Altitudes MRDEM, Ressources naturelles Canada (Licence du gouvernement ouvert – Canada), en m, dans les coordonnées
// locales du circuit de Montréal (origine à la ligne d’arrivée).
import type { Heightmap } from '../heightmap';

/** Relief autour des routes, du plus fin au plus grossier (voir \`layeredHeightAt\`). */
export const MONTREAL_TERRAIN: Heightmap[] = [
${body(near)},
${body(far)},
];
`,
);
