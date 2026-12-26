import type { LifeSpot } from './tremblant-spots';

/**
 * Les emplacements de la rue vivante de Mont-Tremblant, précalculés : ce que décident `tremblantVillage` et
 * `tremblantCountryside` (la moitié du coût du village), sans les formes ni les matériaux, qui restent dans le code.
 * Format : en-tête JSON (noms des sortes, nombre d'emplacements par sorte), puis par emplacement x, y, z, yaw (f64) et
 * couleur (u32) : la relecture est exacte.
 */

const PER_SPOT_BYTES = 4 * 8 + 8;

export function bakeSpots(spots: readonly LifeSpot[]): ArrayBuffer {
  const parts = [...new Set(spots.map((s) => s.part))];
  const json = new TextEncoder().encode(JSON.stringify({ parts, count: spots.length }));
  const start = 4 + json.length + ((8 - ((4 + json.length) % 8)) % 8);
  const out = new ArrayBuffer(start + spots.length * PER_SPOT_BYTES);
  const view = new DataView(out);
  view.setUint32(0, json.length, true);
  new Uint8Array(out, 4, json.length).set(json);
  const f64 = new Float64Array(out, start, spots.length * 4);
  const u32 = new Uint32Array(out, start + spots.length * 32, spots.length * 2);
  spots.forEach((s, i) => {
    f64[i * 4] = s.x;
    f64[i * 4 + 1] = s.y;
    f64[i * 4 + 2] = s.z;
    f64[i * 4 + 3] = s.yaw;
    u32[i * 2] = s.color;
    u32[i * 2 + 1] = parts.indexOf(s.part);
  });
  return out;
}

export function inflateSpots(buffer: ArrayBuffer): LifeSpot[] {
  const length = new DataView(buffer).getUint32(0, true);
  const { parts, count } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as { parts: LifeSpot['part'][]; count: number };
  const start = 4 + length + ((8 - ((4 + length) % 8)) % 8);
  const f64 = new Float64Array(buffer, start, count * 4);
  const u32 = new Uint32Array(buffer, start + count * 32, count * 2);
  return Array.from({ length: count }, (_, i) => ({ part: parts[u32[i * 2 + 1]!]!, x: f64[i * 4]!, y: f64[i * 4 + 1]!, z: f64[i * 4 + 2]!, yaw: f64[i * 4 + 3]!, color: u32[i * 2]! }));
}
