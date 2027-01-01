import { regionToWorld, type CourseDef, type EdgeDef, type Landmark, type NodeDef, type RealRegion } from '../network';
import { tr } from '../../../shared/i18n/tr';
import { ALPE_ALTITUDES, ALPE_PLAN_X, ALPE_PLAN_Z, undelta } from './alpe-dhuez-data';
import { REAL_LANDMARKS } from './landmarks-data';
import { placeLandmarks } from './real-landmarks';

/**
 * L'Alpe d'Huez, la vraie, dans le monde des Érables : la D 211 du centre du Bourg-d'Oisans à la station, 15,2 km, ses
 * 21 virages et ses rampes à plus de 10 %, au bout de la vallée de la Romanche qui part du Village. Tracé et altitudes
 * réels (tools/routes/alpe-dhuez.mjs) à l'échelle 1 ; pour la raccorder, deux choses seulement changent
 * (docs/design/vraies-routes.md) : elle est **tournée d'un quart de tour** (elle monte vers le nord-ouest, à l'écart
 * des Érables) et **abaissée** pour que le Bourg soit à l'altitude du Village. Les panneaux, la carte et la cabine du
 * téléphérique affichent ses vraies cotes (`datumM`).
 */

/**
 * Lisse les altitudes mesurées (moyenne glissante sur ±`half` points, `passes` fois) : le modèle de l'IGN a la finesse
 * d'un mur ou d'un pont, qu'une route ne suit pas. La fenêtre garde sa largeur jusqu'aux bouts (au-delà, la valeur du
 * bout se répète) : rétrécie, elle laissait passer le bruit du relief juste avant l'arrivée (un faux 14 %).
 */
export function smoothAltitudes(alts: readonly number[], half: number, passes: number): number[] {
  let cur = alts.slice();
  const n = cur.length;
  for (let p = 0; p < passes; p++) {
    const next = cur.slice();
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = i - half; k <= i + half; k++) sum += cur[Math.min(n - 1, Math.max(0, k))]!;
      next[i] = sum / (2 * half + 1);
    }
    cur = next;
  }
  return cur;
}

/** Lissage retenu : ±6 points (±120 m), deux passes. Plus court, il laisse des pics à 17-24 % dans les épingles, où le relief mesuré n'est pas celui de la chaussée. */
const ALTS = smoothAltitudes(undelta(ALPE_ALTITUDES), 6, 2);
const N = ALTS.length - 1;
/** Altitude réelle du Bourg-d'Oisans, posée à l'altitude 0 du Village. */
export const ALPE_DATUM_M = ALTS[0]!;

/**
 * Place du Bourg-d'Oisans dans le monde des Érables, 1,6 km à l'ouest du Village. Les données (depuis le Bourg) y sont
 * tournées d'un quart de tour, sans miroir : les virages gardent leur sens.
 */
const PLACE = { origin: [-1600, -300] as [number, number] };

const PLAN_Z = undelta(ALPE_PLAN_Z);
const PLAN = undelta(ALPE_PLAN_X).map((x, i) => regionToWorld(PLACE, x, PLAN_Z[i]!));
const [BOURG, STATION] = [PLAN[0]!, PLAN[PLAN.length - 1]!];
/** Longueur approchée (le tracé lissé est un peu plus court que la ligne brisée) : de quoi garder les points du profil hors des bouts plats. */
const APPROX_M = (() => {
  let L = 0;
  for (let i = 1; i < PLAN.length; i++) L += Math.hypot(PLAN[i]![0] - PLAN[i - 1]![0], PLAN[i]![1] - PLAN[i - 1]![1]);
  return L;
})();

const D211_ID = 'alpe-d211';
const CABLE_ID = 'alpe-telepherique';

export const ALPE_NODES: NodeDef[] = [
  { id: 'alpe-bourg', name: 'Le Bourg-d’Oisans', x: BOURG[0], z: BOURG[1], altitude: 0, datumM: ALPE_DATUM_M, turnaround: D211_ID },
  { id: 'alpe-station', name: 'Alpe d’Huez', x: STATION[0], z: STATION[1], altitude: ALTS[N]! - ALPE_DATUM_M, datumM: ALPE_DATUM_M, turnaround: D211_ID },
];

export const ALPE_EDGES: EdgeDef[] = [
  {
    // La liaison, inventée et plate : du Village au Bourg-d'Oisans.
    id: 'vallee-romanche',
    name: 'Vallée de la Romanche',
    from: 'village',
    to: 'alpe-bourg',
    plan: [[-300, 40], [-700, 60], [-1100, 0], [-1350, -170]],
    profile: [],
  },
  {
    id: D211_ID,
    name: 'Alpe d’Huez (D 211)',
    from: 'alpe-bourg',
    to: 'alpe-station',
    plan: PLAN.slice(1, -1),
    profile: ALTS.map((alt, i): [number, number] => [i / N, Math.round((alt - ALPE_DATUM_M) * 100) / 100]).filter(([f]) => f * APPROX_M > 40 && f * APPROX_M < APPROX_M - 40),
    // Pente maximale mesurée : 13,4 % (au 10e kilomètre). Deux branches de lacet sont à 28 m l'une de l'autre au plus près.
    maxGradePct: 14,
    minSeparationM: 25,
    numberedHairpins: 21,
    datumM: ALPE_DATUM_M,
  },
  {
    // Le retour sans les 15 km de descente : de la station au Village, d'un seul câble, en 90 s. À sens unique, pour
    // que l'Alpe se monte toujours à la force des jambes.
    id: CABLE_ID,
    name: 'Téléphérique de l’Alpe',
    from: 'alpe-station',
    to: 'village',
    plan: [],
    // Têtes de pylône : le câble franchit le rebord du plateau de la station, puis plonge vers la vallée (relevées sur
    // le relief mesuré, au moins 20 m au-dessus de lui ; un test le vérifie).
    profile: [[0.02, 1150], [0.14, 1105], [0.99, 40]],
    oneWay: true,
    surface: 'lift',
    lift: { lengthM: 100, durationS: 90, cable: true },
    datumM: ALPE_DATUM_M,
  },
];

export const ALPE_COURSE: CourseDef = {
  id: 'alpe-dhuez',
  name: 'Alpe d’Huez',
  emoji: '🏔️',
  description: tr('La vraie montée : 15 km et 21 virages du Bourg-d’Oisans à la station, puis la descente ou le téléphérique.'),
  tagline: tr('Oisans · Été'),
  credit: tr('Tracé © les contributeurs d’OpenStreetMap (ODbL) · relief IGN (Licence Ouverte).'),
  guide: [D211_ID],
  back: true,
};

/** Églises, entrées de commune et rues du Bourg, de Huez et de la station, relevées dans OpenStreetMap. */
export const ALPE_LANDMARKS: Landmark[] = placeLandmarks(REAL_LANDMARKS.alpe, { ...PLACE, turns: 1 }, { d211: { edge: D211_ID, plan: PLAN, lengthM: APPROX_M } });

export const ALPE_REGION: RealRegion = {
  id: 'alpe-dhuez',
  edges: [D211_ID, CABLE_ID],
  origin: PLACE.origin,
  datumM: ALPE_DATUM_M,
  // À l'ouest des Érables : le relief mesuré s'installe vers l'ouest (x décroissants).
  terrainFadeX: [-950, -2300],
  reliefFadeX: [-950, -1480],
  // Vallée de la Romanche à 720 m ; forêts jusque vers 2 000 m, prairies d'alpage au-dessus (la station est à 1 850 m).
  floorM: 720,
  treeLineM: 2050,
};
