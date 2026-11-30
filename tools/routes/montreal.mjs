// Données du circuit du Grand Prix Cycliste de Montréal (docs/design/vraies-routes.md) : tracé réel, altitudes réelles,
// rien d'inventé.
//
//   npm i --no-save geotiff
//   node tools/routes/montreal.mjs
//
// Le circuit (12,3 km, 17 tours en course) autour du mont Royal : départ et arrivée sur l'avenue du Parc ; le chemin de la
// Côte-Sainte-Catherine, le boulevard du Mont-Royal, la côte Camillien-Houde (1,8 km à 8 %), le chemin Remembrance, le
// chemin de la Côte-des-Neiges, les avenues Gatineau et Decelles, la côte de la Polytechnique (780 m à 6 %, 200 m à 11 %),
// le chemin de la Rampe, le boulevard Édouard-Montpetit, l'avenue Vincent-d'Indy, le chemin de la Côte-Sainte-Catherine,
// l'avenue Pagnuelo (534 m à 7,5 %), le boulevard du Mont-Royal jusqu'à l'avenue du Parc, qu'on descend jusqu'au
// demi-tour avant l'avenue des Pins, puis 560 m de montée jusqu'à la ligne. Ordre des rues relevé sur le tracé public du
// circuit (cyclingstage.com, grand-prix-cycliste-de-montreal/2023/parcours.kml, repris en 2024 et 2025) : ses points,
// ci-dessous, ne servent qu'à guider le routeur.
//
// Le réseau en garde cinq routes :
// 1. Tracé : itinéraire OSRM (routing.openstreetmap.de, profil vélo : la voie Camillien-Houde et les chemins de
//    l'université ne sont pas tous ouverts aux voitures) sur OpenStreetMap, d'un carrefour à l'autre.
// 2. Plan : la ligne rééchantillonnée tous les 4 m (allers-retours exacts du routeur retirés), puis simplifiée à 1 m près
//    (des rues de ville, des virages serrés).
// 3. Altitudes : relief LiDAR HRDEM de Ressources naturelles Canada (maille de 1 m, lu à 2 m) tous les 20 m le long de
//    la route ; sur les ponts d'OpenStreetMap, l'altitude va en ligne droite d'une culée à l'autre.
//
// Écrit src/domain/course/courses/montreal-data.ts. Crédits : © les contributeurs d'OpenStreetMap (ODbL), Ressources
// naturelles Canada (Licence du gouvernement ouvert – Canada).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HRDEM_1M, MRDEM_30M, openDem } from './canada-dem.mjs';
import { bridgeAltitudes, bridges, d, deltas, localFrame, osrm, resample, simplify, streetNames, unspur, wait, wrap } from './measured-roads.mjs';

const OUT = fileURLToPath(new URL('../../src/domain/course/courses/montreal-data.ts', import.meta.url));
const ALT_STEP_M = 20;
/** Simplification du plan, en m : des rues de ville, des virages serrés à angle droit. */
const SIMPLIFY_M = 1;

/**
 * Points du tracé public, un tous les 250 m environ hors des virages, dans le sens de la course : [lat, lon, cap de
 * passage] (le cap force la bonne chaussée là où la voie Camillien-Houde et le chemin de la Côte-des-Neiges en ont deux).
 * Trois tronçons, chacun avec le profil du routeur qui suit le tracé de la course.
 */
const LEGS = [
  {
    profile: 'car',
    via: [
      [45.51463, -73.5848, 303], // ligne d'arrivée, avenue du Parc
      [45.51597, -73.58770, 303], // 270 m
      [45.51553, -73.59045, 208], // 520 m
      [45.51372, -73.58921, 144], // 770 m
      [45.51325, -73.59139, 284], // 1020 m
      [45.51327, -73.59452, 245], // 1270 m
      [45.51185, -73.59671, 162], // 1520 m
      [45.51095, -73.59391, 121], // 1770 m
      [45.50953, -73.59126, 146], // 2030 m
      [45.50741, -73.59181, 213], // 2280 m
      [45.50545, -73.59338, 196], // 2530 m
      [45.50330, -73.59417, 216], // 2780 m
      [45.50208, -73.59681, 242], // 3030 m
      [45.50061, -73.59922, 221], // 3280 m
      [45.49885, -73.60124, 218], // 3530 m
      [45.49705, -73.60317, 215], // 3780 m
      [45.49522, -73.60506, 227], // 4030 m
      [45.49582, -73.60803, 292], // 4280 m
      [45.49574, -73.61115, 256], // 4530 m
      [45.49548, -73.61432, 270], // 4780 m
      [45.49525, -73.61757, 296], // 5040 m
    ],
  },
  {
    // Les avenues Gatineau, Maréchal et Decelles sont à sens unique pour les voitures, pas pour les vélos de course.
    profile: 'bike',
    via: [
      [45.49525, -73.61757, 296], // 5040 m
      [45.49647, -73.62027, 303], // 5290 m
      [45.49797, -73.62127, 30], // 5540 m
      [45.49734, -73.61891, 126], // 5790 m
      [45.49775, -73.61705, 31], // 6040 m
      [45.49945, -73.61540, 52], // 6290 m
      [45.50136, -73.61370, 32], // 6540 m
      [45.50297, -73.61372, 317], // 6790 m
      [45.50471, -73.61564, 285], // 7045 m
      [45.50322, -73.61778, 248], // 7295 m
      [45.50450, -73.61773, 32], // 7545 m
      [45.50641, -73.61602, 32], // 7795 m
      [45.50831, -73.61429, 32], // 8045 m
      [45.51027, -73.61238, 309], // 8330 m
    ],
  },
  {
    profile: 'car',
    via: [
      [45.51027, -73.61238, 309], // 8330 m
      [45.51150, -73.61506, 303], // 8580 m
      [45.51284, -73.61342, 53], // 8830 m
      [45.51417, -73.61085, 67], // 9080 m
      [45.51385, -73.60824, 122], // 9330 m
      [45.51263, -73.60554, 123], // 9580 m
      [45.51202, -73.60275, 69], // 9830 m
      [45.51229, -73.59988, 40], // 10080 m
      [45.51415, -73.59805, 41], // 10330 m
      [45.51474, -73.59510, 91], // 10580 m
      [45.51461, -73.59190, 87], // 10830 m
      [45.51588, -73.58953, 70], // 11080 m
      [45.51564, -73.58667, 122], // 11330 m
      [45.51463, -73.5848, 123], // ligne d'arrivée
    ],
  },
];

/** Le demi-tour, avenue du Parc, 560 m sous la ligne. */
const U_TURN = [45.51244, -73.57971];

/**
 * Carrefours du réseau, repérés sur l'itinéraire par la rue où l'on entre : le premier pas du routeur sur cette rue
 * commence au carrefour (le nœud d'OpenStreetMap).
 */
const SPLITS = [
  { id: 'camillien', street: 'Voie Camillien-Houde' }, // la côte quitte le boulevard du Mont-Royal
  { id: 'cote-des-neiges', street: 'Chemin de la Côte-des-Neiges' }, // au bas du chemin Remembrance
  { id: 'montpetit', street: 'Boulevard Édouard-Montpetit' }, // au bas du chemin de la Rampe
];

const [LAT0, LON0] = LEGS[0].via[0];
const { toLocal, toLatLon } = localFrame(LAT0, LON0);

// Le tour entier, tronçon après tronçon.
const routes = [];
for (const leg of LEGS) {
  routes.push(await osrm(leg.via, leg.profile));
  await wait(500);
}
const lap = { distance: routes.reduce((sum, r) => sum + r.distance, 0), legs: routes.flatMap((r) => r.legs) };
const lapNames = streetNames(lap);
console.log(`tour : ${(lap.distance / 1000).toFixed(2)} km`);
console.log(lapNames.map(([l, m]) => `    ${l} ${Math.round(m)} m`).join('\n'));
const line = unspur(resample(routes.flatMap((r, k) => r.geometry.coordinates.slice(k ? 1 : 0)).map(toLocal), 4));

/** Rang du point de `line` le plus proche de `p` (coordonnées locales), à partir de `from`. */
function nearestIndex(p, from = 0, to = line.length) {
  let best = from;
  for (let i = from; i < to; i++) if (d(line[i], p) < d(line[best], p)) best = i;
  return best;
}

// Les carrefours : où le routeur entre dans chaque rue (la première fois).
const steps = lap.legs.flatMap((l) => l.steps);
const cuts = SPLITS.map((s) => {
  const step = steps.find((st) => st.name === s.street);
  if (!step) throw new Error(`${s.street} absente de l'itinéraire`);
  return { ...s, at: toLocal(step.maneuver.location) };
});
// Le carrefour de la côte Camillien-Houde est passé deux fois : à l'aller (vers la côte) et au retour (du boulevard du
// Mont-Royal vers l'avenue du Parc).
const iTurn = nearestIndex(cuts[0].at, 0, Math.floor(line.length / 3));
const iCdn = nearestIndex(cuts[1].at, iTurn);
const iMtp = nearestIndex(cuts[2].at, iCdn);
// Au pied de la côte, la voie Camillien-Houde (vers le haut) et le boulevard du Mont-Royal (au retour) sont deux
// chaussées côte à côte sur une cinquantaine de mètres : le carrefour du réseau est là où elles se séparent vraiment,
// le dernier point des 150 premiers mètres de la côte à moins de 12 m du retour.
const returning = line.slice(iMtp);
const nearReturn = (p) => Math.min(...returning.map((q) => d(p, q)));
let iCam = iTurn;
for (let i = iTurn; i < iTurn + 150 / 4; i++) if (nearReturn(line[i]) < 12) iCam = i;
cuts[0].at = line[iCam];
console.log(`pied de la côte : ${((iCam - iTurn) * 4).toFixed(0)} m après le carrefour d'OpenStreetMap`);
const iBack = nearestIndex(cuts[0].at, iMtp);
const sliceAt = (a, b, from, to) => {
  const out = line.slice(a, b + 1);
  out[0] = from;
  out[out.length - 1] = to;
  return out;
};
const FINISH = toLocal([LAT0, LON0].reverse());
console.log(`carrefour Camillien-Houde : ${d(line[iCam], cuts[0].at).toFixed(1)} m à l'aller, ${d(line[iBack], cuts[0].at).toFixed(1)} m au retour`);

// Le bas de l'avenue du Parc, de la ligne au demi-tour.
const down = await osrm([[LAT0, LON0, 123], [...U_TURN, 123]], 'car');
const downLine = unspur(resample(down.geometry.coordinates.map(toLocal), 4));
downLine[0] = FINISH;
downLine[downLine.length - 1] = toLocal([U_TURN[1], U_TURN[0]]);

const ROADS = [
  { id: 'parc', line: sliceAt(0, iCam, FINISH, cuts[0].at) },
  { id: 'camillien', line: sliceAt(iCam, iCdn, cuts[0].at, cuts[1].at) },
  { id: 'polytechnique', line: sliceAt(iCdn, iMtp, cuts[1].at, cuts[2].at) },
  { id: 'pagnuelo', line: sliceAt(iMtp, iBack, cuts[2].at, cuts[0].at) },
  { id: 'parcBas', line: downLine },
];
// Le retour du carrefour à la ligne refait l'avenue du Parc à l'envers : on vérifie qu'il ne s'en écarte pas.
const back = line.slice(iBack);
const worstBack = Math.max(...back.map((p) => Math.min(...ROADS[0].line.map((q) => d(p, q)))));
console.log(`retour à la ligne : ${(back.length * 4).toFixed(0)} m, à ${worstBack.toFixed(1)} m au plus de l'aller`);

const hrdem = await openDem(HRDEM_1M, 1);
const mrdem = await openDem(MRDEM_30M, 0);
const all = ROADS.flatMap((r) => r.line.map(toLatLon));
const box = [Math.min(...all.map((p) => p[0])) - 0.003, Math.min(...all.map((p) => p[1])) - 0.003, Math.max(...all.map((p) => p[0])) + 0.003, Math.max(...all.map((p) => p[1])) + 0.003];
const spans = await bridges(box, toLocal);
console.log(`${spans.length} ponts dans la boîte`);

for (const r of ROADS) {
  r.plan = simplify(r.line, SIMPLIFY_M);
  r.lengthM = 0;
  for (let i = 1; i < r.line.length; i++) r.lengthM += d(r.line[i - 1], r.line[i]);
  const altCount = Math.max(2, Math.round(r.lengthM / ALT_STEP_M));
  r.altPts = resample(r.line, r.lengthM / altCount);
  if (r.altPts.length !== altCount + 1) throw new Error(`${r.id} : ${r.altPts.length} points d'altitude au lieu de ${altCount + 1}`);
  const ll = r.altPts.map(toLatLon);
  const alts = await hrdem.many(ll, r.id);
  const holes = alts.map((a, i) => (Number.isNaN(a) ? i : -1)).filter((i) => i >= 0);
  if (holes.length) {
    const fill = await mrdem.many(holes.map((i) => ll[i]));
    holes.forEach((i, k) => (alts[i] = fill[k]));
    console.log(`  ${r.id} : ${holes.length} points hors du LiDAR, pris au modèle de 30 m`);
  }
  if (alts.some((a) => Number.isNaN(a))) throw new Error(`${r.id} : altitude manquante`);
  const bridged = bridgeAltitudes(r.altPts, alts, spans);
  r.alts = alts;
  console.log(`${r.id} : ${(r.lengthM / 1000).toFixed(2)} km, ${r.plan.length} points en plan, altitudes de ${Math.min(...alts).toFixed(0)} à ${Math.max(...alts).toFixed(0)} m, ${bridged} sur des ponts`);
  await wait(200);
}

writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/montreal.mjs : ne pas modifier à la main.
// Tracé © les contributeurs d'OpenStreetMap (ODbL), via OSRM ; altitudes HRDEM, Ressources naturelles Canada (Licence du
// gouvernement ouvert – Canada).
//
// Chaque série est en demi-mètres, écart d'une valeur à la précédente (la première depuis 0) : voir \`undelta\`
// (alpe-dhuez-data.ts).
import type { MeasuredRoad } from './tremblant-data';

/** Origine des coordonnées locales (x vers l'est, z vers le sud, en m) : la ligne d'arrivée, avenue du Parc. */
export const MONTREAL_ORIGIN = { lat: ${LAT0}, lon: ${LON0} };

// Le tour (${(lap.distance / 1000).toFixed(2)} km) : ${lapNames.map(([l, m]) => `${l} ${Math.round(m)} m`).join(', ')}.
export const MONTREAL_ROADS: Record<${ROADS.map((r) => `'${r.id}'`).join(' | ')}, MeasuredRoad> = {
${ROADS.map(
  (r) => `  // Altitudes tous les ${(r.lengthM / (r.alts.length - 1)).toFixed(2)} m sur ${r.lengthM.toFixed(0)} m.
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
).join('\n')}
};
`,
);
console.log(`écrit ${OUT}`);
