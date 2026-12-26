import { shuffleBytes, unshuffleBytes } from './baked-instances';
import type { ChristmasLayout, Garland, Spot } from './christmas-layout';

/**
 * Le décor de Noël précalculé : les places des sapins, sucres d'orge, bonshommes de neige, cadeaux et guirlandes, une fois
 * écartées celles des rues transversales et de la fête du jour de course. Les nombres s'écrivent en f64, tels que le calcul
 * les a faits : la relecture est identique bit à bit. Chaque catégorie est rangée par plan d'octets avant le gzip.
 *
 * Format (petit-boutiste) : l'en-tête JSON `{ trees, canes, snowmen, gifts, garlands }` (les effectifs) précédé de sa longueur
 * (u32), un bourrage à 8 octets, puis chaque catégorie : 5 f64 par place (x, y, z, yaw, scale), 11 par guirlande (les deux
 * poteaux puis la hauteur de chaussée).
 */

const SPOT_F64 = 5;
const GARLAND_F64 = 2 * SPOT_F64 + 1;
const KINDS = ['trees', 'canes', 'snowmen', 'gifts'] as const;

const spotValues = (s: Spot) => [s.x, s.y, s.z, s.yaw, s.scale];
const spotAt = (v: Float64Array, at: number): Spot => ({ x: v[at]!, y: v[at + 1]!, z: v[at + 2]!, yaw: v[at + 3]!, scale: v[at + 4]! });

export function bakeChristmas(layout: ChristmasLayout): ArrayBuffer {
  const counts = { trees: layout.trees.length, canes: layout.canes.length, snowmen: layout.snowmen.length, gifts: layout.gifts.length, garlands: layout.garlands.length };
  const json = new TextEncoder().encode(JSON.stringify(counts));
  const start = 4 + json.length + ((8 - ((4 + json.length) % 8)) % 8);
  const doubles = (counts.trees + counts.canes + counts.snowmen + counts.gifts) * SPOT_F64 + counts.garlands * GARLAND_F64;
  const out = new ArrayBuffer(start + doubles * 8);
  new DataView(out).setUint32(0, json.length, true);
  new Uint8Array(out, 4, json.length).set(json);
  let at = start;
  const put = (values: number[], count: number, stride: number) => {
    const bytes = shuffleBytes(new Uint8Array(new Float64Array(values).buffer), count, stride * 8);
    new Uint8Array(out, at, bytes.length).set(bytes);
    at += bytes.length;
  };
  for (const kind of KINDS) put(layout[kind].flatMap(spotValues), layout[kind].length, SPOT_F64);
  put(layout.garlands.flatMap((g) => [...spotValues(g.a), ...spotValues(g.b), g.y]), layout.garlands.length, GARLAND_F64);
  return out;
}

export function inflateChristmas(buffer: ArrayBuffer): ChristmasLayout {
  const length = new DataView(buffer).getUint32(0, true);
  const counts = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as Record<'trees' | 'canes' | 'snowmen' | 'gifts' | 'garlands', number>;
  let at = 4 + length + ((8 - ((4 + length) % 8)) % 8);
  const take = (count: number, stride: number): Float64Array => {
    const bytes = unshuffleBytes(new Uint8Array(buffer, at, count * stride * 8), count, stride * 8);
    at += bytes.length;
    return new Float64Array(bytes.buffer, 0, count * stride);
  };
  const out: ChristmasLayout = { trees: [], canes: [], snowmen: [], gifts: [], garlands: [] };
  for (const kind of KINDS) {
    const v = take(counts[kind], SPOT_F64);
    for (let i = 0; i < counts[kind]; i++) out[kind].push(spotAt(v, i * SPOT_F64));
  }
  const g = take(counts.garlands, GARLAND_F64);
  for (let i = 0; i < counts.garlands; i++) {
    const o = i * GARLAND_F64;
    out.garlands.push({ a: spotAt(g, o), b: spotAt(g, o + SPOT_F64), y: g[o + 2 * SPOT_F64]! } satisfies Garland);
  }
  return out;
}
