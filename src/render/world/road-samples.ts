import type { Edge } from '../../domain/course/network';
import { sideOf, type WorldLayout } from './world-layout';

/** Un point de l'axe d'une route : sa place, le côté gauche (`sideOf`) et la hauteur de la chaussée. */
export interface RoadSample {
  x: number;
  z: number;
  sideX: number;
  sideZ: number;
  y: number;
}

/** Rotation au plus d'une facette de chaussée, en rad, et morceaux au plus d'une bande. */
const FACET_TURN_RAD = (5 * Math.PI) / 180;
const FACETS_MAX = 4;

/**
 * Les abscisses où couper la bande de `s0` à `s1` : ses deux bouts en ligne droite, davantage en virage serré, pour que
 * le bord de la chaussée reste rond.
 */
export function bandCuts(e: Edge, s0: number, s1: number): number[] {
  const turn = e.smoothHeadingAt(s1) - e.smoothHeadingAt(s0);
  const angle = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
  const n = Math.min(FACETS_MAX, Math.max(1, Math.ceil(angle / FACET_TURN_RAD)));
  return Array.from({ length: n + 1 }, (_, k) => (k === n ? s1 : s0 + (k * (s1 - s0)) / n));
}

/**
 * Les points de l'axe des routes, retenus. Chaussée, bas-côtés, lignes, bordures : une vingtaine de bandes suivent les
 * mêmes routes aux mêmes abscisses, et chacune recalculait la place, le cap et la hauteur de chaque point. Ils ne sont
 * plus calculés qu'une fois. Une valeur retenue est celle que le calcul aurait rendue : rien ne change au dessin.
 */
export class RoadSamples {
  private readonly points = new Map<Edge, Map<number, RoadSample>>();
  private readonly velodrome = new Map<Edge, Map<number, boolean>>();

  constructor(private readonly layout: WorldLayout) {}

  at(e: Edge, s: number): RoadSample {
    let byS = this.points.get(e);
    if (!byS) this.points.set(e, (byS = new Map()));
    let sample = byS.get(s);
    if (!sample) {
      const p = e.pointAt(s);
      // Cap continu : avec celui du segment, les bords d’un virage serré partent en dents de scie.
      const side = sideOf(e.smoothHeadingAt(s));
      sample = { x: p.x, z: p.z, sideX: side.x, sideZ: side.z, y: this.layout.y(e.altitudeAt(s), p.x, p.z) };
      byS.set(s, sample);
    }
    return sample;
  }

  /** La route passe-t-elle sous un vélodrome en `s` ? (son accès a sa propre route) */
  underVelodrome(e: Edge, s: number): boolean {
    let byS = this.velodrome.get(e);
    if (!byS) this.velodrome.set(e, (byS = new Map()));
    let under = byS.get(s);
    if (under === undefined) {
      const p = e.pointAt(s);
      under = this.layout.underVelodrome(p.x, p.z);
      byS.set(s, under);
    }
    return under;
  }
}
