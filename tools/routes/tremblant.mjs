// Données du parcours vélo de l'IRONMAN 70.3 Mont-Tremblant (docs/design/vraies-routes.md) : tracé réel, altitudes
// réelles, rien d'inventé.
//
//   npm i --no-save geotiff
//   node tools/routes/tremblant.mjs
//
// Le parcours (90 km, une boucle ; le 140.6 en fait deux) : de la station, la montée Ryan vers le sud, la 117 jusqu'à
// Labelle (demi-tour), retour par la 117, crochet par Saint-Jovite (demi-tour), la montée Ryan vers le nord, le chemin
// Duplessis jusqu'à Lac-Supérieur (demi-tour), retour à la station. Ordre des routes et points de demi-tour relevés sur
// les tracés publics de l'épreuve (RideWithGPS, routes 16266771 et 26697855).
//
// Le réseau en garde cinq routes, chacune parcourue à l'aller puis au retour :
// 1. Tracé : itinéraire OSRM (routing.openstreetmap.de, profil voiture) sur OpenStreetMap, route par route, par les
//    points de passage ci-dessous. Une chaussée par route : la 117 à chaussées séparées est suivie par sa chaussée nord.
// 2. Plan : la ligne rééchantillonnée tous les 4 m (allers-retours exacts du routeur retirés), puis simplifiée à 2 m près.
// 3. Altitudes : relief LiDAR HRDEM de Ressources naturelles Canada (maille de 1 m, lu à 4 m) tous les 20 m le long de
//    la route ; sur les ponts d'OpenStreetMap (le modèle est celui du sol nu, la rivière en dessous), l'altitude va en
//    ligne droite d'une culée à l'autre.
//
// Écrit src/domain/course/courses/tremblant-data.ts. Crédits : © les contributeurs d'OpenStreetMap (ODbL), Ressources
// naturelles Canada (Licence du gouvernement ouvert – Canada).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HRDEM_1M, MRDEM_30M, openDem } from './canada-dem.mjs';

const OUT = fileURLToPath(new URL('../../src/domain/course/courses/tremblant-data.ts', import.meta.url));
const UA = { 'User-Agent': 'route-data-builder/1.0' };
const ALT_STEP_M = 20;
/** Simplification du plan, en m : la 117 et la montée Ryan sont de longues courbes, que 2 m de tolérance ne déforment pas. */
const SIMPLIFY_M = 2;

/**
 * Lieux du parcours, [lat, lon] et, s'il le faut, le cap de passage (en degrés, 0 au nord) : la montée Ryan est à
 * chaussées séparées à l'échangeur, et le routeur doit prendre la bonne.
 */
const STATION = [46.20912, -74.58248]; // départ et arrivée : la zone de transition, chemin de la Forêt
const VOYAGEURS = [46.205533, -74.585909]; // chemin des Voyageurs au chemin Duplessis
// La montée Ryan, vers le sud, où la bretelle de la 117 s'en sépare : elle la longe sur 50 m depuis son départ, presque
// parallèle ; le carrefour du réseau est là où les deux routes partent vraiment chacune de leur côté.
const RYAN_117 = [46.13324, -74.613772];
const LABELLE = [46.27672, -74.74358]; // demi-tour, rue Jubinville
/**
 * Le routeur accroche un point posé sur le carrefour à la bretelle plutôt qu'à la montée Ryan : les routes qui partent
 * de là sont calculées depuis 90 m plus haut sur la montée, puis coupées au carrefour (`from`) ; celle qui y arrive est
 * calculée plus loin vers le sud, puis coupée de même (`to`).
 */
const RYAN_117_NORTH = [46.13413, -74.6137, 180];
const BREBEUF = [46.11856, -74.60486]; // le chemin de Brébeuf à la rue de Saint-Jovite
const SAINT_JOVITE = [46.118422, -74.597747]; // demi-tour, rue de Saint-Jovite
const LAC_SUPERIEUR = [46.208635, -74.515203]; // demi-tour, chemin Duplessis
const south = (p) => [...p, 180];
const north = (p) => [...p, 0];

/** Les routes du réseau : départ, points de passage, arrivée. */
const ROADS = [
  { id: 'station', via: [STATION, VOYAGEURS] },
  // Pas de point de passage dans un rond-point : le routeur en ferait le tour complet pour le toucher.
  { id: 'ryan', via: [[...VOYAGEURS, 300], [46.13245, -74.61401, 180]], to: RYAN_117 },
  { id: 'route117', via: [RYAN_117_NORTH, LABELLE], from: RYAN_117 },
  // Saint-Jovite : l'aller du parcours, par l'ancienne 117 et le chemin de Brébeuf jusqu'au demi-tour rue de
  // Saint-Jovite. Le retour réel passe par la rue Demontigny et l'autre branche de l'ancienne 117 (sens uniques, à 50 m) :
  // le réseau n'en garde qu'une, comme une chaussée de la 117.
  { id: 'jovite', via: [RYAN_117_NORTH, [46.13245, -74.61401, 180], [46.13056, -74.61132, 150], [46.11452, -74.606], BREBEUF, SAINT_JOVITE], from: RYAN_117 },
  { id: 'duplessis', via: [[...VOYAGEURS, 120], LAC_SUPERIEUR] },
];

const [LAT0, LON0] = STATION;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const KY = 110540;
const toLocal = ([lon, lat]) => [(lon - LON0) * KX, -(lat - LAT0) * KY];
const toLatLon = ([x, z]) => [LAT0 - z / KY, LON0 + x / KX];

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

/** Retire les allers-retours exacts du routeur (la trace revient sur ses pas à moins de 3 m). */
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

/** Distance du point p au segment [a, b]. */
function segDist(p, a, b) {
  const ex = b[0] - a[0];
  const ez = b[1] - a[1];
  const len2 = ex * ex + ez * ez;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / len2)) : 0;
  return Math.hypot(a[0] + ex * t - p[0], a[1] + ez * t - p[1]);
}

async function osrm(via, profile = 'car') {
  const bearings = via.map((p) => (p[2] === undefined ? '' : `${p[2]},60`)).join(';');
  const url = `https://routing.openstreetmap.de/routed-${profile}/route/v1/driving/${via.map(([a, o]) => `${o},${a}`).join(';')}?overview=full&geometries=geojson&steps=true&bearings=${bearings}`;
  for (let tries = 0; ; tries++) {
    try {
      const json = await (await fetch(url, { headers: UA })).json();
      if (json.code !== 'Ok') throw new Error(`OSRM : ${json.code} ${json.message ?? ''}`);
      return json.routes[0];
    } catch (err) {
      if (tries >= 4) throw err;
      await wait(3000 * (tries + 1));
    }
  }
}

/** Ponts routiers d'OpenStreetMap dans la boîte (sud, ouest, nord, est), en coordonnées locales. */
async function bridges(box) {
  const q = `[out:json][timeout:60];way["bridge"]["bridge"!="no"]["highway"](${box.join(',')});out geom;`;
  for (let tries = 0; ; tries++) {
    try {
      const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(q)}` });
      const json = await res.json();
      return json.elements.filter((w) => w.geometry?.length >= 2).map((w) => w.geometry.map((g) => toLocal([g.lon, g.lat])));
    } catch (err) {
      if (tries >= 4) throw err;
      await wait(5000 * (tries + 1));
    }
  }
}

const hrdem = await openDem(HRDEM_1M, 2);
const mrdem = await openDem(MRDEM_30M, 0);
const roads = [];
for (const road of ROADS) {
  const route = await osrm(road.via, road.profile);
  let line = unspur(resample(route.geometry.coordinates.map(toLocal), 4));
  if (road.from) {
    // Départ calculé plus haut : la ligne commence au point le plus proche du vrai carrefour.
    const node = toLocal([road.from[1], road.from[0]]);
    let best = 0;
    for (let i = 0; i < 40 && i < line.length; i++) if (d(line[i], node) < d(line[best], node)) best = i;
    line = line.slice(best);
  }
  if (road.to) {
    // Arrivée calculée plus loin : la ligne s'arrête au point le plus proche du vrai carrefour.
    const node = toLocal([road.to[1], road.to[0]]);
    let best = line.length - 1;
    for (let i = line.length - 1; i >= line.length - 60 && i >= 0; i--) if (d(line[i], node) < d(line[best], node)) best = i;
    line = line.slice(0, best + 1);
  }
  // Les bouts exacts : les nœuds du réseau, partagés par les routes qui s'y croisent.
  const start = road.from ?? road.via[0];
  const stop = road.to ?? road.via[road.via.length - 1];
  line[0] = toLocal([start[1], start[0]]);
  line[line.length - 1] = toLocal([stop[1], stop[0]]);
  const plan = simplify(line, SIMPLIFY_M);
  let lengthM = 0;
  for (let i = 1; i < line.length; i++) lengthM += d(line[i - 1], line[i]);
  const altCount = Math.max(2, Math.round(lengthM / ALT_STEP_M));
  const altPts = resample(line, lengthM / altCount);
  if (altPts.length !== altCount + 1) throw new Error(`${road.id} : ${altPts.length} points d'altitude au lieu de ${altCount + 1}`);
  const names = [];
  for (const leg of route.legs) {
    for (const s of leg.steps) {
      const label = `${s.name || '?'}${s.ref ? ` (${s.ref})` : ''}`;
      if (names.length && names[names.length - 1][0] === label) names[names.length - 1][1] += s.distance;
      else names.push([label, s.distance]);
    }
  }
  roads.push({ ...road, line, plan, lengthM, altPts, names });
  await wait(500);
}

// Ponts : une boîte autour de toutes les routes.
const all = roads.flatMap((r) => r.line.map(toLatLon));
const box = [Math.min(...all.map((p) => p[0])) - 0.005, Math.min(...all.map((p) => p[1])) - 0.005, Math.max(...all.map((p) => p[0])) + 0.005, Math.max(...all.map((p) => p[1])) + 0.005];
const spans = await bridges(box);
console.log(`${spans.length} ponts dans la boîte`);

for (const r of roads) {
  const ll = r.altPts.map(toLatLon);
  let alts = await hrdem.many(ll, r.id);
  const holes = alts.map((a, i) => (Number.isNaN(a) ? i : -1)).filter((i) => i >= 0);
  if (holes.length) {
    // Hors du relevé LiDAR : le modèle à 30 m.
    const fill = await mrdem.many(holes.map((i) => ll[i]));
    holes.forEach((i, k) => (alts[i] = fill[k]));
    console.log(`  ${r.id} : ${holes.length} points hors du LiDAR, pris au modèle de 30 m`);
  }
  if (alts.some((a) => Number.isNaN(a))) throw new Error(`${r.id} : altitude manquante`);
  // Sur un pont, le modèle donne le fond de la vallée : on va en ligne droite d'une culée à l'autre.
  const onBridge = r.altPts.map((p) => spans.some((w) => w.some((q, k) => k > 0 && segDist(p, w[k - 1], q) < 6)));
  let bridged = 0;
  for (let i = 0; i < alts.length; i++) {
    if (!onBridge[i]) continue;
    let j = i;
    while (j < alts.length && onBridge[j]) j++;
    // Une culée de part et d'autre (20 m plus loin) : l'altitude de la chaussée au sol.
    const a = Math.max(0, i - 1);
    const b = Math.min(alts.length - 1, j);
    for (let k = i; k < j; k++) alts[k] = alts[a] + ((alts[b] - alts[a]) * (k - a)) / Math.max(1, b - a);
    bridged += j - i;
    i = j;
  }
  r.alts = alts;
  console.log(`${r.id} : ${(r.lengthM / 1000).toFixed(2)} km, ${r.plan.length} points en plan, ${alts.length} altitudes de ${Math.min(...alts).toFixed(0)} à ${Math.max(...alts).toFixed(0)} m, ${bridged} sur des ponts`);
  console.log(r.names.map(([l, m]) => `    ${l} ${Math.round(m)} m`).join('\n'));
}

// Au demi-mètre près, en écarts d'un point au suivant : le tracé est chargé au lancement de l'application, dont le poids
// est compté (tools/ci/bundle-budget.mjs).
const deltas = (values) => {
  let prev = 0;
  return values.map((v) => {
    const q = Math.round(v * 2);
    const dv = q - prev;
    prev = q;
    return dv;
  });
};
const wrap = (arr) => arr.join(',').replace(/((?:[^,]*,){40})/g, '$1\n    ');
writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/tremblant.mjs : ne pas modifier à la main.
// Tracé © les contributeurs d'OpenStreetMap (ODbL), via OSRM ; altitudes HRDEM, Ressources naturelles Canada (Licence du
// gouvernement ouvert – Canada).
//
// Chaque série est en demi-mètres, écart d'une valeur à la précédente (la première depuis 0) : voir \`undelta\`
// (alpe-dhuez-data.ts).

/** Origine des coordonnées locales (x vers l'est, z vers le sud, en m) : le départ, à la station. */
export const TREMBLANT_ORIGIN = { lat: ${LAT0}, lon: ${LON0} };

/** Une route mesurée : tracé en plan (x, z) d'un bout à l'autre, altitudes à intervalles égaux le long de lui. */
export interface MeasuredRoad {
  x: number[];
  z: number[];
  alts: number[];
}

export const TREMBLANT_ROADS: Record<${ROADS.map((r) => `'${r.id}'`).join(' | ')}, MeasuredRoad> = {
${roads
  .map(
    (r) => `  // ${r.names.map(([l, m]) => `${l} ${Math.round(m)} m`).join(', ')}.
  // Altitudes tous les ${(r.lengthM / (r.alts.length - 1)).toFixed(2)} m sur ${r.lengthM.toFixed(0)} m.
  ${r.id}: {
    x: [
    ${wrap(deltas(r.plan.map((p) => p[0])))}
    ],
    z: [
    ${wrap(deltas(r.plan.map((p) => p[1])))}
    ],
    alts: [
    ${wrap(deltas(r.alts))}
    ],
  },`,
  )
  .join('\n')}
};
`,
);
