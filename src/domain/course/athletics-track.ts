/**
 * La piste d'athlétisme au centre du vélodrome : 400 m, 4 couloirs, forme officielle (lignes droites de 84,39 m et
 * virages en demi-cercle de 36,5 m de rayon). Elle mord un peu sur la bordure en béton du vélodrome.
 *
 * Même repère que `VelodromeTrack` : origine au centre de la pelouse, x vers l'est, z vers le sud. `s` est la distance
 * courue depuis la ligne d'arrivée, face à celle du vélodrome, sur la ligne droite du sud ; on tourne à gauche. Ses
 * deux carrefours sont en pleine ligne droite : ailleurs, le trajet arrondirait le virage à leur passage (`CORNER_M`).
 */
import { tr } from '../../shared/i18n/tr';
import type { EdgeDef, NodeDef } from './network';
import { FINISH_S, type VelodromeSite } from './velodrome-track';

export const ATHLETICS = {
  lapM: 400,
  lanes: 4,
  laneM: 1.22,
  /** Rayon intérieur des virages (la corde). */
  radiusM: 36.5,
  /** La ligne sur laquelle on court (et se mesure le tour) : 30 cm de la corde. */
  lineM: 0.3,
} as const;

const RUN_RADIUS_M = ATHLETICS.radiusM + ATHLETICS.lineM;

/** Longueur de chaque ligne droite : ce qu'il reste des 400 m une fois les deux demi-cercles courus. */
export const ATHLETICS_STRAIGHT_M = (ATHLETICS.lapM - 2 * Math.PI * RUN_RADIUS_M) / 2;

/** Point du stade à `s` m de l'arrivée, sur le stade de rayon `radiusM` (la ligne de course par défaut). */
export function athleticsPoint(s: number, radiusM: number = RUN_RADIUS_M): { x: number; z: number } {
  const half = ATHLETICS_STRAIGHT_M / 2;
  const bend = Math.PI * RUN_RADIUS_M;
  // `t` se compte depuis l'entrée du virage est ; l'arrivée est `half - FINISH_S` avant elle.
  const t = (((s - (half - FINISH_S)) % ATHLETICS.lapM) + ATHLETICS.lapM) % ATHLETICS.lapM;
  if (t < bend) {
    const a = t / RUN_RADIUS_M;
    return { x: half + radiusM * Math.sin(a), z: radiusM * Math.cos(a) };
  }
  if (t < bend + ATHLETICS_STRAIGHT_M) return { x: half - (t - bend), z: -radiusM };
  if (t < 2 * bend + ATHLETICS_STRAIGHT_M) {
    const a = (t - bend - ATHLETICS_STRAIGHT_M) / RUN_RADIUS_M;
    return { x: -half - radiusM * Math.sin(a), z: -radiusM * Math.cos(a) };
  }
  return { x: -half + (t - 2 * bend - ATHLETICS_STRAIGHT_M), z: radiusM };
}

/** La boucle du stade dans le monde : deux moitiés de 200 m à sens unique, reliées à aucune autre route. */
export function athleticsRoads(site: VelodromeSite): { nodes: NodeDef[]; edges: EdgeDef[] } {
  const at = (s: number): [number, number] => {
    const p = athleticsPoint(s);
    return site.toWorld(p.x, p.z);
  };
  const half = ATHLETICS.lapM / 2;
  const path = (from: number): [number, number][] => Array.from({ length: half + 1 }, (_, i) => at(from + i));
  const node = (id: string, name: string, s: number): NodeDef => {
    const [x, z] = at(s);
    return { id, name, x, z, altitude: site.def.altitude };
  };
  const edge = (id: string, from: string, to: string, s: number): EdgeDef => ({
    id,
    name: tr('Piste d’athlétisme'),
    from,
    to,
    plan: [],
    profile: [],
    path: path(s),
    oneWay: true,
    surface: 'athletics',
    laneM: 0,
    minSeparationM: 1, // au ras de la piste du vélodrome
  });
  return {
    nodes: [node('stade-arrivee', tr('Stade · arrivée'), 0), node('stade-oppose', tr('Stade · ligne opposée'), half)],
    edges: [edge('stade-1', 'stade-arrivee', 'stade-oppose', 0), edge('stade-2', 'stade-oppose', 'stade-arrivee', half)],
  };
}
