// Données de la montée de l'Alpe d'Huez (docs/design/vraies-routes.md) : tracé réel, altitudes réelles, rien d'inventé.
//
//   node tools/routes/alpe-dhuez.mjs
//
// 1. Tracé : itinéraire du centre du Bourg-d'Oisans à la station par la D 211 (les 21 virages), calculé par OSRM
//    (routing.openstreetmap.de, profil voiture) sur les données OpenStreetMap.
// 2. Plan : la ligne est rééchantillonnée tous les 4 m (les allers-retours exacts du routeur retirés), puis simplifiée à
//    0,6 m près : les lignes droites gardent peu de points, les lacets tous ceux qu'il faut.
// 3. Altitudes : IGN RGE ALTI (maille de 1 à 5 m) tous les 20 m le long de la route. Le modèle Copernicus (90 m) donnait
//    des pentes fausses de 20 à 30 % dans les lacets.
//
// Écrit src/domain/course/courses/alpe-dhuez-data.ts. Crédits : © les contributeurs d'OpenStreetMap (ODbL), IGN
// (Licence Ouverte 2.0).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../src/domain/course/courses/alpe-dhuez-data.ts', import.meta.url));
const UA = { 'User-Agent': 'route-data-builder/1.0' };
/**
 * Départ (place du centre du Bourg-d'Oisans), arrivée (ligne du haut de la station) et, entre les deux, les points de la
 * D 211 qui gardent le routeur sur la montée des courses : sans eux, il coupe par Huez et la D 211F et les quatre derniers
 * virages ne sont plus les vrais. [lat, lon].
 */
const VIA = [[45.0575, 6.033], [45.0837, 6.0576], [45.0887, 6.0605], [45.09253, 6.06951], [45.0947, 6.07085]];
const ALT_STEP_M = 20;

const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

function resample(pts, step) {
  const out = [pts[0]];
  let rest = step;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1];
    const b = pts[i];
    let len = d(a, b);
    while (len >= rest) {
      const t = rest / len;
      a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      out.push(a);
      len -= rest;
      rest = step;
    }
    rest -= len;
  }
  const last = pts[pts.length - 1];
  if (d(out[out.length - 1], last) > step / 4) out.push(last);
  else out[out.length - 1] = last;
  return out;
}

/** Retire les allers-retours exacts du routeur (la trace revient sur ses pas à moins de 3 m) ; un lacet n'est pas touché. */
function unspur(pts) {
  const out = pts.slice();
  for (let i = 1; i < out.length - 1; i++) {
    let k = 0;
    while (i - k - 1 >= 0 && i + k + 1 < out.length && d(out[i - k - 1], out[i + k + 1]) < 3) k++;
    if (k >= 3) {
      out.splice(i - k + 1, 2 * k);
      i = Math.max(0, i - k - 1);
    }
  }
  return out;
}

/** Douglas-Peucker : garde les points qui s'écartent de plus de `tol` m de la corde. */
function simplify(pts, tol) {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const [ax, az] = pts[i];
    const [bx, bz] = pts[j];
    const len = Math.hypot(bx - ax, bz - az) || 1;
    let worst = 0;
    let at = -1;
    for (let k = i + 1; k < j; k++) {
      const off = Math.abs((bx - ax) * (az - pts[k][1]) - (ax - pts[k][0]) * (bz - az)) / len;
      if (off > worst) [worst, at] = [off, k];
    }
    if (worst > tol) {
      keep[at] = 1;
      stack.push([i, at], [at, j]);
    }
  }
  return pts.filter((_, k) => keep[k]);
}

const url = `https://routing.openstreetmap.de/routed-car/route/v1/driving/${VIA.map(([a, o]) => `${o},${a}`).join(';')}?overview=full&geometries=geojson&steps=true`;
const json = await (await fetch(url, { headers: UA })).json();
if (json.code !== 'Ok') throw new Error(`OSRM : ${json.code} ${json.message ?? ''}`);
const route = json.routes[0];
const c = route.geometry.coordinates;
const [lon0, lat0] = c[0];
const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
const ky = 110540;
const line = unspur(resample(c.map(([lon, lat]) => [(lon - lon0) * kx, -(lat - lat0) * ky]), 4));
const plan = simplify(line, 0.6);

let lengthM = 0;
for (let i = 1; i < line.length; i++) lengthM += d(line[i - 1], line[i]);
// Un point d'altitude tous les `step` m exactement (≈ ALT_STEP_M), le dernier à l'arrivée.
const altCount = Math.round(lengthM / ALT_STEP_M);
const altStep = lengthM / altCount;
const altPts = resample(line, altStep);
if (altPts.length !== altCount + 1) throw new Error(`échantillonnage : ${altPts.length} points au lieu de ${altCount + 1}`);
const alts = [];
for (let i = 0; i < altPts.length; i += 100) {
  const part = altPts.slice(i, i + 100);
  const lon = part.map((p) => (lon0 + p[0] / kx).toFixed(6)).join('|');
  const lat = part.map((p) => (lat0 - p[1] / ky).toFixed(6)).join('|');
  const res = await fetch(`https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=${lon}&lat=${lat}&resource=ign_rge_alti_wld&zonly=true`, { headers: UA });
  const got = await res.json();
  if (!got.elevations) throw new Error(`IGN ${res.status} ${JSON.stringify(got).slice(0, 200)}`);
  alts.push(...got.elevations.map((e) => (typeof e === 'number' ? e : e.z)));
  await wait(400);
}
for (let i = 0; i < alts.length; i++) if (!(alts[i] > -100)) throw new Error(`IGN : pas d'altitude au point ${i}`);

const names = [];
for (const leg of route.legs) {
  for (const s of leg.steps) {
    const label = `${s.name || '?'}${s.ref ? ` (${s.ref})` : ''}`;
    if (names.length && names[names.length - 1][0] === label) names[names.length - 1][1] += s.distance;
    else names.push([label, s.distance]);
  }
}

// Au demi-mètre près, en écarts d'un point au suivant : le tracé est chargé au lancement de l'application, dont le poids
// est compté (tools/ci/bundle-budget.mjs) ; ce format pèse trois fois moins que des coordonnées en clair.
const deltas = (values) => {
  let prev = 0;
  return values.map((v) => {
    const q = Math.round(v * 2);
    const d = q - prev;
    prev = q;
    return d;
  });
};
const wrap = (arr) => arr.join(',').replace(/((?:[^,]*,){40})/g, '$1\n  ');
writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/alpe-dhuez.mjs : ne pas modifier à la main.
// Tracé © les contributeurs d'OpenStreetMap (ODbL), via OSRM ; altitudes IGN RGE ALTI (Licence Ouverte 2.0).
// Routes empruntées : ${names.map(([l, m]) => `${l} ${Math.round(m)} m`).join(', ')}.
//
// Chaque série est en demi-mètres, écart d'une valeur à la précédente (la première depuis 0) : voir \`undelta\`.

/** Origine des coordonnées locales (x vers l'est, z vers le sud, en m) : le départ, au centre du Bourg-d'Oisans. */
export const ALPE_ORIGIN = { lat: ${lat0}, lon: ${lon0} };
/** Tracé en plan, du départ à l'arrivée : x puis z de chaque point. */
export const ALPE_PLAN_X = [
  ${wrap(deltas(plan.map((p) => p[0])))}
];
export const ALPE_PLAN_Z = [
  ${wrap(deltas(plan.map((p) => p[1])))}
];
/** Altitudes à intervalles égaux le long du tracé (${altStep.toFixed(2)} m sur ${lengthM.toFixed(0)} m), du départ à l'arrivée. */
export const ALPE_ALTITUDES = [
  ${wrap(deltas(alts))}
];

/** Valeurs en m d'une série d'écarts en demi-mètres. */
export function undelta(series: readonly number[]): number[] {
  let q = 0;
  return series.map((d) => (q += d) / 2);
}
`,
);
console.log(`Alpe d'Huez : ${(lengthM / 1000).toFixed(2)} km, ${plan.length} points en plan (sur ${line.length}), ${alts.length} altitudes de ${Math.min(...alts).toFixed(0)} à ${Math.max(...alts).toFixed(0)} m`);
console.log(names.map(([l, m]) => `  ${l} ${Math.round(m)} m`).join('\n'));
