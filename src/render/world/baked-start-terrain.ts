import { shuffleBytes, unshuffleBytes } from './baked-instances';
import type { ChunkSample } from './terrain';

/**
 * Le sol des abords du départ d'une course, précalculé : pour chaque morceau de 128 m que le lancement construit avant la
 * première image (`NEAR_TERRAIN_M`), les hauteurs et talus échantillonnés et la peinture de chaque sommet (couleur de
 * près et de loin, part de pré, roche, grand modelé). C'est ce qui coûtait 4,7 s sur 24 au Pixel 9 ; les normales, les
 * parois et l'index se recalculent, ils sont rapides.
 *
 * Un fichier par course (`start-<course>-<clé>.bin`, même enveloppe que le monde précalculé) : le sol ne dépend pas de la
 * saison (l'hiver ne change que la part qui garde la neige, recalculée).
 *
 * Format (petit-boutiste) : le nombre de morceaux (u32), par morceau sa clé, la longueur de ses hauteurs et celle de sa
 * peinture (3 × u32) ; puis, rangés par plan d'octets, toutes les hauteurs, toute la peinture (f32), et tous les talus (u8).
 */

export type StartTerrain = Map<number, ChunkSample>;

export function bakeStartTerrain(samples: StartTerrain): ArrayBuffer {
  const entries = [...samples.entries()].sort((a, b) => a[0] - b[0]);
  let heights = 0;
  let paint = 0;
  for (const [, s] of entries) {
    heights += s.heights.length;
    paint += s.paint.length;
  }
  const headLen = 4 + entries.length * 12;
  const out = new ArrayBuffer(headLen + (heights + paint) * 4 + heights);
  const view = new DataView(out);
  view.setUint32(0, entries.length, true);
  const allHeights = new Float32Array(heights);
  const allPaint = new Float32Array(paint);
  const allBetween = new Uint8Array(heights);
  let h = 0;
  let p = 0;
  entries.forEach(([key, s], k) => {
    view.setUint32(4 + k * 12, key, true);
    view.setUint32(8 + k * 12, s.heights.length, true);
    view.setUint32(12 + k * 12, s.paint.length, true);
    allHeights.set(s.heights, h);
    allBetween.set(s.between, h);
    allPaint.set(s.paint, p);
    h += s.heights.length;
    p += s.paint.length;
  });
  const bytes = new Uint8Array(out);
  bytes.set(shuffleBytes(new Uint8Array(allHeights.buffer), heights, 4), headLen);
  bytes.set(shuffleBytes(new Uint8Array(allPaint.buffer), paint, 4), headLen + heights * 4);
  bytes.set(allBetween, headLen + (heights + paint) * 4);
  return out;
}

export function inflateStartTerrain(buffer: ArrayBuffer): StartTerrain {
  const view = new DataView(buffer);
  const count = view.getUint32(0, true);
  const headLen = 4 + count * 12;
  let heights = 0;
  let paint = 0;
  for (let k = 0; k < count; k++) {
    heights += view.getUint32(8 + k * 12, true);
    paint += view.getUint32(12 + k * 12, true);
  }
  const allHeights = new Float32Array(unshuffleBytes(new Uint8Array(buffer, headLen, heights * 4), heights, 4).buffer);
  const allPaint = new Float32Array(unshuffleBytes(new Uint8Array(buffer, headLen + heights * 4, paint * 4), paint, 4).buffer);
  const allBetween = new Uint8Array(buffer, headLen + (heights + paint) * 4, heights);
  const out: StartTerrain = new Map();
  let h = 0;
  let p = 0;
  for (let k = 0; k < count; k++) {
    const nh = view.getUint32(8 + k * 12, true);
    const np = view.getUint32(12 + k * 12, true);
    out.set(view.getUint32(4 + k * 12, true), {
      heights: allHeights.subarray(h, h + nh),
      between: allBetween.subarray(h, h + nh),
      paint: allPaint.subarray(p, p + np),
    });
    h += nh;
    p += np;
  }
  return out;
}
