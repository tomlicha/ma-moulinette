import { surfaceY } from './cross-ground';
import type { Storefront } from './storefronts';
import { CURB_OUT_M, SIDEWALK_LIFT_M, SIDEWALK_OUT_M, type StreetPlacement } from './street-layout';
import type { WorldLayout } from './world-layout';

/**
 * Les terrasses devant les cafés et les restos : leurs places seules. Montréal les range l'hiver venu ; la nôtre aussi.
 */

/** Le milieu d'une terrasse, devant la façade, en m. */
const OUT_M = 0.95;
/** Demi-largeur de la terrasse, et son encombrement, en m. */
const HALF_M = 0.8;
const RADIUS_M = 1.2;

/** `free(x, z, r)` : la place est-elle libre ? `snow(x, z)` : la part d'hiver. */
export function terraceItems(
  layout: WorldLayout,
  storefronts: readonly Storefront[],
  free: (x: number, z: number, r: number) => boolean,
  snow: (x: number, z: number) => number = () => 0,
): StreetPlacement[] {
  const out: StreetPlacement[] = [];
  for (const f of storefronts) {
    if (f.kind === 'depanneur') continue;
    const nx = Math.sin(f.yaw);
    const nz = Math.cos(f.yaw);
    const x = f.x + nx * OUT_M;
    const z = f.z + nz * OUT_M;
    const dist = layout.nearestRoad(x, z).dist;
    if (dist < CURB_OUT_M + HALF_M || snow(x, z) > 0 || !free(x, z, RADIUS_M)) continue;
    const lift = dist < SIDEWALK_OUT_M + HALF_M ? SIDEWALK_LIFT_M : 0.03;
    // Le `+x` de la terrasse vers la rue.
    out.push({ part: 'terrace', x, y: surfaceY(layout, x, z) + lift, z, yaw: Math.atan2(-nz, nx), pitch: 0, color: 0xffffff });
  }
  return out;
}
