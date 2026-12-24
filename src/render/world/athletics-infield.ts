/**
 * La piste d'athlétisme au centre du vélodrome : le revêtement rouge, les traits des 4 couloirs et la ligne d'arrivée.
 * Repère local du vélodrome ; cotes dans `domain/course/athletics-track.ts`.
 */
import { ATHLETICS, ATHLETICS_STRAIGHT_M, athleticsPoint } from '../../domain/course/athletics-track';

type V = [number, number, number];

/** Au-dessus de la pelouse et de ses traits (3 cm au plus), sous les semelles (4 cm). */
const SURFACE_Y = 0.032;
const LINE_Y = 0.038;
const LINE_W = 0.08;
/** Largeur maximale du terrain de rugby, qui tient entre les deux lignes droites avec la cabine des juges. */
export const PITCH_MAX_W = 66;

const OUTER_M = ATHLETICS.radiusM + ATHLETICS.lanes * ATHLETICS.laneM;

/** Vrai si (x, z) est sur la pelouse, à 75 cm au moins en dedans de la corde. */
export function insideAthletics(x: number, z: number): boolean {
  return Math.hypot(Math.max(Math.abs(x) - ATHLETICS_STRAIGHT_M / 2, 0), z) <= ATHLETICS.radiusM - 0.75;
}

/** Bande entre les stades de rayons `from` et `to` : rangées prêtes pour `ribbon`, un point tous les 50 cm. */
function band(from: number, to: number, y: number): V[][] {
  const n = ATHLETICS.lapM * 2;
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = i / 2;
    return [from, to].map((r): V => {
      const p = athleticsPoint(s, r);
      return [p.x, y, p.z];
    });
  });
}

/** Le revêtement, les traits des couloirs (corde et bord extérieur compris) et la ligne d'arrivée. */
export function athleticsBands(): { surface: V[][]; lines: V[][][]; finish: V[][] } {
  const lines = Array.from({ length: ATHLETICS.lanes + 1 }, (_, i) => {
    const r = ATHLETICS.radiusM + i * ATHLETICS.laneM;
    return band(r - LINE_W / 2, r + LINE_W / 2, LINE_Y);
  });
  const { x } = athleticsPoint(0);
  const finish = [x - 0.15, x + 0.15].map((fx): V[] => [
    [fx, LINE_Y + 0.002, ATHLETICS.radiusM],
    [fx, LINE_Y + 0.002, OUTER_M],
  ]);
  return { surface: band(ATHLETICS.radiusM, OUTER_M, SURFACE_Y), lines, finish };
}
