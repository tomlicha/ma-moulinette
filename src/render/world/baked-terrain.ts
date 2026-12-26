import { shuffleBytes, unshuffleBytes } from './baked-instances';
import type { SampledGrid } from './terrain';

/**
 * Les hauteurs du relief lointain précalculées : chaque sommet de la grille de 96 m cherche le sol le plus bas autour de
 * lui (neuf lectures du relief près des routes), ce qui fait presque tout le coût du relief lointain. Les hauteurs (f32,
 * telles que le maillage les garde) et les talus entre deux lacets (u8) s'écrivent à la compilation.
 *
 * Format (petit-boutiste) : le nombre de sommets (u32), le bourrage à 4 octets, les hauteurs rangées par plan d'octets,
 * puis les talus.
 */

export function bakeTerrain(grid: SampledGrid): ArrayBuffer {
  const n = grid.heights.length;
  const out = new ArrayBuffer(4 + n * 4 + n);
  new DataView(out).setUint32(0, n, true);
  new Uint8Array(out, 4, n * 4).set(shuffleBytes(new Uint8Array(grid.heights.buffer, grid.heights.byteOffset, n * 4), n, 4));
  new Uint8Array(out, 4 + n * 4, n).set(grid.between);
  return out;
}

export function inflateTerrain(buffer: ArrayBuffer): SampledGrid {
  const n = new DataView(buffer).getUint32(0, true);
  const bytes = unshuffleBytes(new Uint8Array(buffer, 4, n * 4), n, 4);
  return { heights: new Float32Array(bytes.buffer, 0, n), between: new Uint8Array(buffer.slice(4 + n * 4, 4 + n * 5)) };
}
