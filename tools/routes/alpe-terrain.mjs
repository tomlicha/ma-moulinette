// Relief réel autour de l'Alpe d'Huez (docs/design/vraies-routes.md), pour la vue 3D : rien d'inventé.
//
//   node tools/routes/alpe-terrain.mjs
//
// Deux grilles d'altitudes IGN RGE ALTI (Licence Ouverte 2.0), dans les coordonnées du monde (origine et projection
// de tools/routes/alpe-dhuez.mjs, x vers l'est, z vers le sud) :
// - proche : la boîte de la route élargie de 1,8 km, tous les 50 m (le sol des versants qu'on longe) ;
// - lointaine : 32 km de côté autour de la route, tous les 250 m (les Grandes Rousses, l'Oisans à l'horizon).
//
// Écrit src/domain/course/courses/alpe-dhuez-terrain.ts, que seule la vue 3D importe (chargée à la demande).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DATA = fileURLToPath(new URL('../../src/domain/course/courses/alpe-dhuez-data.ts', import.meta.url));
const OUT = fileURLToPath(new URL('../../src/domain/course/courses/alpe-dhuez-terrain.ts', import.meta.url));
const UA = { 'User-Agent': 'route-data-builder/1.0' };
const BATCH = 100;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

const src = readFileSync(DATA, 'utf8');
const lat0 = Number(/lat: ([\d.-]+)/.exec(src)[1]);
const lon0 = Number(/lon: ([\d.-]+)/.exec(src)[1]);
// Le tracé est en écarts de demi-mètres (voir alpe-dhuez.mjs) : on refait les coordonnées.
const series = (name) => {
  let q = 0;
  return new RegExp(`${name} = \\[([^\\]]*)\\]`).exec(src)[1].split(',').map((d) => (q += Number(d)) / 2);
};
const xs = series('ALPE_PLAN_X');
const zs = series('ALPE_PLAN_Z');
const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
const ky = 110540;
let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity];
for (let i = 0; i < xs.length; i++) {
  minX = Math.min(minX, xs[i]);
  maxX = Math.max(maxX, xs[i]);
  minZ = Math.min(minZ, zs[i]);
  maxZ = Math.max(maxZ, zs[i]);
}

async function grid(name, x0, z0, cellM, cols, rows) {
  const pts = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) pts.push([x0 + c * cellM, z0 + r * cellM]);
  const alts = [];
  for (let i = 0; i < pts.length; i += BATCH) {
    const part = pts.slice(i, i + BATCH);
    const lon = part.map((p) => (lon0 + p[0] / kx).toFixed(6)).join('|');
    const lat = part.map((p) => (lat0 - p[1] / ky).toFixed(6)).join('|');
    let got;
    for (let tries = 0; tries < 5 && !got; tries++) {
      try {
        const res = await fetch(`https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=${lon}&lat=${lat}&resource=ign_rge_alti_wld&zonly=true`, { headers: UA });
        const json = await res.json();
        got = json.elevations;
      } catch {
        got = undefined;
      }
      if (!got) await wait(3000 * (tries + 1));
    }
    if (!got) throw new Error(`${name} : pas d'altitudes au lot ${i / BATCH}`);
    alts.push(...got.map((e) => (typeof e === 'number' ? e : e.z)));
    if ((i / BATCH) % 20 === 0) process.stdout.write(`\r${name} ${Math.round((100 * i) / pts.length)} %`);
    await wait(250);
  }
  // Trous du modèle (-99999) : la moyenne des voisins valables.
  for (let i = 0; i < alts.length; i++) {
    if (alts[i] > -100) continue;
    const near = [i - 1, i + 1, i - cols, i + cols].map((k) => alts[k]).filter((v) => v > -100);
    alts[i] = near.length ? near.reduce((a, b) => a + b, 0) / near.length : 0;
  }
  console.log(`\r${name} : ${cols} × ${rows}, de ${Math.min(...alts).toFixed(0)} à ${Math.max(...alts).toFixed(0)} m`);
  return { x0, z0, cellM, cols, rows, alts: alts.map((a) => Math.round(a)) };
}

const NEAR_PAD = 1800;
const NEAR_CELL = 50;
const nx0 = Math.floor((minX - NEAR_PAD) / NEAR_CELL) * NEAR_CELL;
const nz0 = Math.floor((minZ - NEAR_PAD) / NEAR_CELL) * NEAR_CELL;
const near = await grid('proche', nx0, nz0, NEAR_CELL, Math.ceil((maxX + NEAR_PAD - nx0) / NEAR_CELL) + 1, Math.ceil((maxZ + NEAR_PAD - nz0) / NEAR_CELL) + 1);

const FAR_SIDE = 32000;
const FAR_CELL = 250;
const n = FAR_SIDE / FAR_CELL + 1;
const cx = (minX + maxX) / 2;
const cz = (minZ + maxZ) / 2;
const far = await grid('lointaine', Math.round((cx - FAR_SIDE / 2) / FAR_CELL) * FAR_CELL, Math.round((cz - FAR_SIDE / 2) / FAR_CELL) * FAR_CELL, FAR_CELL, n, n);

const body = (g) => {
  const rows = [];
  for (let r = 0; r < g.rows; r++) rows.push(g.alts.slice(r * g.cols, (r + 1) * g.cols).join(','));
  return `{ x0: ${g.x0}, z0: ${g.z0}, cellM: ${g.cellM}, cols: ${g.cols}, rows: ${g.rows}, alts: [\n${rows.join(',\n')}\n] }`;
};
writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/alpe-terrain.mjs : ne pas modifier à la main.
// Altitudes IGN RGE ALTI (Licence Ouverte 2.0), en m, dans les coordonnées du monde de l'Alpe d'Huez.
import type { Heightmap } from '../heightmap';

/** Relief autour de la route, du plus fin au plus grossier (voir \`layeredHeightAt\`). */
export const ALPE_TERRAIN: Heightmap[] = [
${body(near)},
${body(far)},
];
`,
);
