import type { Edge } from './network';

/** Une épingle tourne d'au moins ce cap sur `HAIRPIN_SPAN_M`, en degrés. */
export const HAIRPIN_TURN_DEG = 120;
/** Longueur de route sur laquelle on mesure le virage, en m (la moitié de part et d'autre du sommet). */
export const HAIRPIN_SPAN_M = 80;
/** Deux épingles sont au moins à cette distance l'une de l'autre, en m. */
const MIN_GAP_M = 120;

export interface Hairpin {
  /** Abscisse du sommet du virage depuis le départ de la route, en m. */
  s: number;
  /** Sens du virage dans le sens de définition de la route : 1 à droite, -1 à gauche. */
  turn: 1 | -1;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Les épingles d'une route, dans son sens de définition : là où le cap tourne d'au moins `HAIRPIN_TURN_DEG` sur
 * `HAIRPIN_SPAN_M` de route. Le sommet est le milieu de la zone où le virage atteint ce seuil.
 */
export function findHairpins(edge: Edge, stepM = 5): Hairpin[] {
  const half = HAIRPIN_SPAN_M / 2;
  const limit = (HAIRPIN_TURN_DEG * Math.PI) / 180;
  const out: Hairpin[] = [];
  let zone: { from: number; to: number; turn: number } | undefined;
  const close = () => {
    if (zone && (out.length === 0 || zone.from - out[out.length - 1]!.s > MIN_GAP_M)) {
      out.push({ s: (zone.from + zone.to) / 2, turn: zone.turn > 0 ? 1 : -1 });
    }
    zone = undefined;
  };
  for (let s = half; s <= edge.lengthM - half; s += stepM) {
    const d = wrap(edge.headingAt(s + half) - edge.headingAt(s - half));
    if (Math.abs(d) > limit) {
      if (zone) zone.to = s;
      else zone = { from: s, to: s, turn: d };
    } else if (zone) close();
  }
  close();
  return out;
}
