import type { Edge } from '../../domain/course/network';
import { surfaceY } from './cross-ground';
import { placedBuildings, type PlacedBuilding } from './real-buildings';
import { SIDEWALK_LIFT_M } from './street-layout';
import { sideOf, type WorldLayout } from './world-layout';

/** Le sol au bord des routes de Mont-Tremblant : où un objet de la rue peut se tenir, sans rien dessiner. */

export type LifePart = 'bush' | 'firpot' | 'terrace' | 'skirack' | 'bikerack' | 'ruralbox' | 'woodpile' | 'canoes';

export interface LifeSpot {
  part: LifePart;
  x: number;
  y: number;
  z: number;
  /** Rotation autour de y : le `+x` de la forme vers la route. */
  yaw: number;
  color: number;
}

export interface Circle {
  x: number;
  z: number;
  r: number;
}

/** La place qu'un objet prend autour de lui le long de la route, en m. */
export const LIFE_RADIUS: Record<LifePart, number> = { bush: 0.45, firpot: 0.45, terrace: 1.6, skirack: 1.2, bikerack: 1.2, ruralbox: 0.3, woodpile: 1.4, canoes: 2.2 };
/** Et vers le bâtiment qu'il longe, en m. */
const DEPTH_M: Record<LifePart, number> = { bush: 0.3, firpot: 0.3, terrace: 0.8, skirack: 0.3, bikerack: 0.8, ruralbox: 0.2, woodpile: 0.5, canoes: 0.9 };

/** Au-delà, le bas-côté asphalté ou le trottoir d'une ville s'arrête, en m. */
const PAVED_OUT_M = 4.5;

/** (x, z) est-il dans l'emprise de `b`, élargie de `by` ? */
function inside(b: PlacedBuilding, x: number, z: number, by: number): boolean {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  const u = (x - b.x) * c + (z - b.z) * s;
  const v = (z - b.z) * c - (x - b.x) * s;
  return Math.abs(u) < b.w / 2 + by && Math.abs(v) < b.d / 2 + by;
}

export class TremblantGround {
  readonly spots: LifeSpot[] = [];
  private readonly buildings = placedBuildings();

  constructor(
    private readonly layout: WorldLayout,
    /** Ce qui est déjà pris : lieux, décor de Noël. */
    private readonly taken: readonly Circle[] = [],
  ) {}

  /** Un bâtiment, l'eau ou une place prise interdisent-ils `part` en (x, z) ? */
  blocked(x: number, z: number, part: LifePart): boolean {
    const r = LIFE_RADIUS[part];
    return (
      this.taken.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r) ||
      this.buildings.some((b) => Math.hypot(b.x - x, b.z - z) < b.w + b.d && inside(b, x, z, DEPTH_M[part])) ||
      this.layout.waterAt(x, z).sd < 2
    );
  }

  /** Pose `part` à `lat` de l'axe de `e` en `s`, du côté `side`, face à la route ; rien si la place n'est pas libre. */
  put(part: LifePart, e: Edge, s: number, side: 1 | -1, lat: number, color = 0xffffff): LifeSpot | undefined {
    if (s < 0 || s > e.lengthM) return undefined;
    const p = e.pointAt(s);
    const across = sideOf(e.headingAt(s));
    const x = p.x + across.x * side * lat;
    const z = p.z + across.z * side * lat;
    const r = LIFE_RADIUS[part];
    // Une autre chaussée passe plus près : on serait dessus.
    if (this.layout.nearestRoad(x, z).dist < lat - 0.3) return undefined;
    if (this.spots.some((o) => Math.hypot(o.x - x, o.z - z) < LIFE_RADIUS[o.part] + r) || this.blocked(x, z, part)) return undefined;
    const y = lat < PAVED_OUT_M ? this.layout.y(e.altitudeAt(s), p.x, p.z) + SIDEWALK_LIFT_M : surfaceY(this.layout, x, z);
    const spot = { part, x, y, z, yaw: Math.atan2(across.z * side, -across.x * side), color };
    this.spots.push(spot);
    return spot;
  }
}
