import type { Heightmap } from './heightmap';

/**
 * Fichier binaire d'un relief (liste de grilles, de la plus fine à la plus grossière), lu par la vue 3D à la demande
 * plutôt que compilé dans son code : 140 000 altitudes en tableaux de nombres JavaScript pesaient ~24 Mio de mémoire
 * et plus de la moitié du code de la vue ; en `Int16Array`, 0,3 Mio.
 *
 * Format (petit-boutiste) : un en-tête de 8 octets (nombre de grilles en uint32, 4 octets de réserve), puis pour chaque
 * grille 32 octets (x0, z0, cellM en float64 ; cols, rows en uint32) suivis de cols × rows altitudes en int16 (entiers,
 * en m), complétées à un multiple de 8 octets.
 */
const HEADER_BYTES = 8;
const GRID_BYTES = 32;

const padded = (bytes: number): number => Math.ceil(bytes / 8) * 8;

export function packHeightmaps(maps: readonly Heightmap[]): Uint8Array {
  const size = maps.reduce((n, g) => n + GRID_BYTES + padded(g.cols * g.rows * 2), HEADER_BYTES);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint32(0, maps.length, true);
  let at = HEADER_BYTES;
  for (const g of maps) {
    if (g.alts.length !== g.cols * g.rows) throw new Error(`grille incomplète : ${g.alts.length} altitudes pour ${g.cols} × ${g.rows}`);
    view.setFloat64(at, g.x0, true);
    view.setFloat64(at + 8, g.z0, true);
    view.setFloat64(at + 16, g.cellM, true);
    view.setUint32(at + 24, g.cols, true);
    view.setUint32(at + 28, g.rows, true);
    at += GRID_BYTES;
    for (let i = 0; i < g.alts.length; i++) {
      const alt = g.alts[i]!;
      if (!Number.isInteger(alt) || alt < -32768 || alt > 32767) throw new Error(`altitude hors format : ${alt}`);
      view.setInt16(at + i * 2, alt, true);
    }
    at += padded(g.alts.length * 2);
  }
  return out;
}

/** Relit les grilles d'un fichier `packHeightmaps`. Les altitudes sont des vues sur `buffer`, sans copie. */
export function unpackHeightmaps(buffer: ArrayBuffer): Heightmap[] {
  const view = new DataView(buffer);
  const count = view.getUint32(0, true);
  const maps: Heightmap[] = [];
  let at = HEADER_BYTES;
  for (let k = 0; k < count; k++) {
    const cols = view.getUint32(at + 24, true);
    const rows = view.getUint32(at + 28, true);
    const alts = new Int16Array(buffer, at + GRID_BYTES, cols * rows);
    maps.push({ x0: view.getFloat64(at, true), z0: view.getFloat64(at + 8, true), cellM: view.getFloat64(at + 16, true), cols, rows, alts });
    at += GRID_BYTES + padded(cols * rows * 2);
  }
  return maps;
}
