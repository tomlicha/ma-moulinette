import { RoadNetwork, type EdgeDef, type NetworkDef, type NodeDef } from '../network';
import { ALPE_ALTITUDES, ALPE_PLAN_X, ALPE_PLAN_Z, undelta } from './alpe-dhuez-data';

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
const PLAN_Z = undelta(ALPE_PLAN_Z);
const PLAN = undelta(ALPE_PLAN_X).map((x, i): [number, number] => [x, PLAN_Z[i]!]);
const [BOURG, STATION] = [PLAN[0]!, PLAN[PLAN.length - 1]!];
/** Longueur approchée (le tracé lissé est un peu plus court que la ligne brisée) : de quoi garder les points du profil hors des bouts plats. */
const APPROX_M = (() => {
  let L = 0;
  for (let i = 1; i < PLAN.length; i++) L += Math.hypot(PLAN[i]![0] - PLAN[i - 1]![0], PLAN[i]![1] - PLAN[i - 1]![1]);
  return L;
})();

const BOURG_NODE: NodeDef = { id: 'alpe-bourg', name: 'Le Bourg-d’Oisans', x: BOURG[0], z: BOURG[1], altitude: ALTS[0]!, terminus: true };
const STATION_NODE: NodeDef = { id: 'alpe-station', name: 'Alpe d’Huez', x: STATION[0], z: STATION[1], altitude: ALTS[N]!, terminus: true };
const D211: EdgeDef = {
  id: 'alpe-d211',
  name: 'Alpe d’Huez (D 211)',
  from: BOURG_NODE.id,
  to: STATION_NODE.id,
  plan: PLAN.slice(1, -1),
  profile: ALTS.map((alt, i): [number, number] => [i / N, Math.round(alt * 100) / 100]).filter(([f]) => f * APPROX_M > 40 && f * APPROX_M < APPROX_M - 40),
};

/**
 * L'Alpe d'Huez, la vraie : la D 211 du centre du Bourg-d'Oisans (717 m) à la station (1 841 m), 14,6 km, ses 21 virages
 * et ses rampes à plus de 10 %. Tracé et altitudes réels (tools/routes/alpe-dhuez.mjs), coordonnées locales depuis le
 * départ. Un monde à elle seule : on monte, on fait demi-tour en haut et l'on redescend (docs/design/vraies-routes.md).
 *
 * Le contrôle de cohérence garde ses règles, sauf deux : la pente (le trainer, lui, s'arrête à 10 %) et l'écart entre
 * deux passages de la route, que les lacets resserrent.
 */
export const ALPE_DHUEZ_DEF: NetworkDef = {
  id: 'alpe-dhuez',
  name: 'Alpe d’Huez',
  tagline: 'Oisans · Été',
  credit: 'Tracé © les contributeurs d’OpenStreetMap (ODbL) · relief IGN (Licence Ouverte).',
  // Pente maximale mesurée : 13,4 % (au 10e kilomètre). Deux branches de lacet sont à 28 m l'une de l'autre au plus près.
  rules: { maxGradePct: 14, minSeparationM: 25 },
  // Relief réel à l'image : exagéré, une rampe à 13 % aurait l'air d'un mur. Vallée de la Romanche à 720 m ; forêts
  // jusque vers 2 000 m, prairies d'alpage au-dessus (la station est à 1 850 m).
  landscape: { relief: 1, floorM: 720, treeLineM: 2050 },
  start: { edge: 'alpe-d211', forward: true },
  nodes: [BOURG_NODE, STATION_NODE],
  edges: [D211],
  // Les 21 virages, numérotés comme sur place (le 21 en bas), chacun avec son panneau.
  numberedHairpins: true,
  courses: [
    {
      id: 'alpe-dhuez',
      name: 'Alpe d’Huez',
      description: 'La vraie montée : 14 km et 21 virages du Bourg-d’Oisans à la station, puis la descente.',
      guide: ['alpe-d211'],
      back: true,
    },
  ],
};

export const ALPE_DHUEZ = new RoadNetwork(ALPE_DHUEZ_DEF);
