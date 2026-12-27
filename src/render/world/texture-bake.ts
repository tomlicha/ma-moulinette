import { drain } from '../../shared/util/background';
import { bakeNoiseBytes } from '../core/noise-bytes';
import { GROUND_SIZE, halve, paintGround, paintRoad, ROAD_SIZE } from './ground-paint';
import type { WearScale } from './ground-wear';

/**
 * Les textures que le sol et la route lisent au pixel, en octets : le bruit (plan et cube) et l'usure de la chaussée et du
 * pré. Elles ne dépendent ni du parcours ni du point de départ, seulement de `scale` : on les calcule dans un worker
 * (`texture-bake.worker.ts`) pendant que la page calcule le plan du monde, au lieu de 2,4 s de la page même sur un
 * Pixel 9 (`docs/performance.md`).
 */
export interface TextureBytes {
  noise: Uint8Array<ArrayBuffer>;
  cube: Uint8Array<ArrayBuffer>;
  road: Uint8Array<ArrayBuffer>;
  ground: Uint8Array<ArrayBuffer>;
}

/** Ce que le worker reçoit. */
export interface TextureBakeRequest {
  scale: WearScale;
  /** Largeur de la chaussée, en m (`2 * ROAD_HALF`). */
  roadWidthM: number;
}

/** Tout, d'un bloc : les mêmes octets que `bakeNoise` et `bakeGroundWear` à la même taille. */
export function bakeTextureBytes({ scale, roadWidthM }: TextureBakeRequest): TextureBytes {
  const { noise, cube } = bakeNoiseBytes();
  let road = drain(paintRoad(roadWidthM));
  let ground = drain(paintGround());
  if (scale === 0.5) {
    road = halve(road, ROAD_SIZE.w, ROAD_SIZE.h);
    ground = halve(ground, GROUND_SIZE, GROUND_SIZE);
  }
  return { noise, cube, road, ground };
}
