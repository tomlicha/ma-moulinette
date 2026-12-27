import { bakeCubeSlices, bakeNoiseRows } from './perlin';

/**
 * Les octets du bruit précalculé (`noise-texture.ts` en fait des textures). Sans three.js ni DOM : le même calcul se fait
 * sur la page, par tranches, ou d'un bloc dans un worker (`world/texture-bake.ts`).
 */
export const NOISE_SIZE = 512;
export const NOISE_PERIOD = 64;
/** Plan de coupe du bruit 3D : hors des nœuds de la grille, où un bruit de gradient s'annule. */
export const SLICE_Y = 0.37;
/** Le bruit en trois dimensions : un octet par texel, quatre texels par maille, 16 mailles de période. */
export const CUBE_SIZE = 64;
export const CUBE_PERIOD = 16;

/** Le plan (RVBA, 512 × 512) et le cube (R, 64³), d'un bloc. */
export function bakeNoiseBytes(): { noise: Uint8Array<ArrayBuffer>; cube: Uint8Array<ArrayBuffer> } {
  const noise = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  bakeNoiseRows(noise, NOISE_SIZE, NOISE_PERIOD, SLICE_Y, 0, NOISE_SIZE);
  const cube = new Uint8Array(CUBE_SIZE ** 3);
  bakeCubeSlices(cube, CUBE_SIZE, CUBE_PERIOD, 0, CUBE_SIZE);
  return { noise, cube };
}
