import type { Surroundings } from '../../domain/sound/places';
import { smoothstep } from '../core/noise';
import { sideOf, type RoadHit, type WorldLayout } from './world-layout';
import { forestCover, treelineFactor } from './vegetation';
import type { WinterMask } from './winter';

/** Où l'on regarde s'il y a des arbres : deux cercles autour du joueur, en m, et leurs points. */
const RINGS_M = [28, 65];
const POINTS = 6;
/** Au-delà, on n'entend plus la rive, en m. */
const WATER_HEARD_M = 140;
/** De part et d'autre de soi, pour savoir de quel côté est l'eau, en m. */
const EARS_M = 12;

/**
 * Ce qui entoure le joueur, pour le son. Une seule responsabilité : lire la même carte que le décor (forêts, ville, lacs,
 * neige), pour qu'on entende ce qu'on voit.
 */
export class SurroundingsProbe {
  private readonly hit: RoadHit = { dist: Infinity, alt: 0, edge: -1, s: 0 };

  constructor(
    private readonly layout: WorldLayout,
    private readonly snow: WinterMask,
  ) {}

  /** En (x, z), à l'altitude `altitude` de la route, dans le sens `heading`. */
  at(x: number, z: number, altitude: number, heading: number, night: boolean): Surroundings {
    const { layout } = this;
    const road = layout.nearestRoad(x, z, this.hit);
    const city = layout.hasCity ? layout.urbanAt(road) : 0;
    const maples = layout.autumnAt(road);
    const wood = this.cover(x, z) * treelineFactor(layout.ecoAlt(altitude, x, z));
    return {
      trees: Math.max(smoothstep(0.1, 0.65, wood), 0.8 * maples) * (1 - city),
      city,
      ...this.water(x, z, heading),
      winter: this.snow.at(x, z),
      night,
    };
  }

  /** Part de forêt alentour. */
  private cover(x: number, z: number): number {
    let sum = 0;
    for (const r of RINGS_M) {
      for (let i = 0; i < POINTS; i++) {
        const a = (2 * Math.PI * i) / POINTS;
        const px = x + r * Math.cos(a);
        const pz = z + r * Math.sin(a);
        if (this.layout.waterAt(px, pz).sd > 7) sum += forestCover(px, pz, this.layout.realWeight(px, pz));
      }
    }
    return sum / (RINGS_M.length * POINTS);
  }

  private water(x: number, z: number, heading: number): { water: number; waterPan: number } {
    const { sd } = this.layout.waterAt(x, z);
    if (sd >= WATER_HEARD_M) return { water: 0, waterPan: 0 };
    const left = sideOf(heading);
    const l = this.layout.waterAt(x + left.x * EARS_M, z + left.z * EARS_M).sd;
    const r = this.layout.waterAt(x - left.x * EARS_M, z - left.z * EARS_M).sd;
    const side = (l - r) / (2 * EARS_M);
    return { water: (1 - Math.max(0, sd) / WATER_HEARD_M) ** 2, waterPan: Number.isFinite(side) ? 0.7 * Math.min(1, Math.max(-1, side)) : 0 };
  }
}
