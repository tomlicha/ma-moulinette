/**
 * Le monde précalculé : ce que `buildWorldSteps` décide une fois pour toutes (où se posent les immeubles, les voitures
 * garées, le village de Mont-Tremblant) écrit à la compilation, puis relu au lancement au lieu d'être recalculé.
 *
 * Un fichier par variante de saison (`bakedVariant`) : l'hiver et Noël changent ce qui se pose. Il est fabriqué par
 * `npm run bake` (`tools/bake/`), rangé dans `src/assets/baked/` sous le nom `<variante>-<clé>.bin`, jamais versionné. La
 * clé (`__BAKE_KEY__`) est l'empreinte du code qui l'a produit : un fichier d'un autre code n'est jamais relu. Sans
 * fichier (serveur de développement, premier lancement), le monde se calcule comme avant : le précalcul n'est qu'un raccourci.
 *
 * Format : `BKW1`, la longueur de l'en-tête (u32 petit-boutiste), l'en-tête JSON `{ sections: { nom: [début, longueur] } }`,
 * un bourrage à 4 octets, puis les sections. L'ensemble est compressé en gzip (le serveur ne compresse pas ce type de fichier).
 */

import type * as THREE from 'three/webgpu';
import type { ChristmasLayout } from './christmas-layout';
import type { SampledGrid } from './terrain';
import type { LifeSpot } from './tremblant-spots';

/** Les sections connues : chacune est le format de sa famille (voir `baked-city.ts`, `baked-spots.ts`). */
export interface BakedWorld {
  cityBuildings?: ArrayBuffer;
  cityStreets?: ArrayBuffer;
  tremblantLife?: ArrayBuffer;
  roadside?: ArrayBuffer;
  tremblantRoadside?: ArrayBuffer;
  christmas?: ArrayBuffer;
  terrain?: ArrayBuffer;
  /** Le sol des abords du départ d'une course (`baked-start-terrain.ts`) : un fichier à part par course (`startFileName`). */
  startTerrain?: ArrayBuffer;
}

/**
 * Là où le monde écrit ce qu'il décide, quand on le lui demande (`WorldOptions.capture`) : une fonction par famille,
 * fournie par `baked-writer.ts`. L'application n'en passe aucune : le code qui écrit ne fait pas partie de ce qu'elle livre.
 */
export interface BakeSink {
  cityBuildings(group: THREE.Group, added: { x: number; z: number; r: number }[]): void;
  cityStreets(group: THREE.Group): void;
  tremblantLife(spots: readonly LifeSpot[]): void;
  roadside(group: THREE.Group): void;
  tremblantRoadside(group: THREE.Group): void;
  christmas(layout: ChristmasLayout): void;
  terrain(grid: SampledGrid): void;
}

declare const __BAKE_KEY__: string;

/** La variante de saison : `winter-xmas`, `winter-plain`, `plain-xmas` ou `plain-plain`. */
export function bakedVariant(winter: boolean, christmas: boolean): string {
  return `${winter ? 'winter' : 'plain'}-${christmas ? 'xmas' : 'plain'}`;
}

/** Les variantes que l'on précalcule : celles de l'année (la quatrième n'existe que dans les bancs et se calcule). */
export const BAKED_VARIANTS = ['plain-plain', 'winter-plain', 'winter-xmas'] as const;

/** Le nom du fichier précalculé des abords du départ d'une course (le sol ne dépend pas de la saison). */
export function startFileName(courseId: string): string {
  return `start-${courseId}`;
}

const MAGIC = 0x31574b42; // « BKW1 »

export function packBaked(world: BakedWorld): Uint8Array {
  const entries = Object.entries(world).filter((e): e is [string, ArrayBuffer] => e[1] instanceof ArrayBuffer);
  let at = 0;
  const sections: Record<string, [number, number]> = {};
  for (const [name, buf] of entries) {
    sections[name] = [at, buf.byteLength];
    at += buf.byteLength + ((4 - (buf.byteLength % 4)) % 4);
  }
  const json = new TextEncoder().encode(JSON.stringify({ sections }));
  const start = 8 + json.length + ((4 - ((8 + json.length) % 4)) % 4);
  const out = new Uint8Array(start + at);
  const view = new DataView(out.buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, json.length, true);
  out.set(json, 8);
  for (const [name, buf] of entries) out.set(new Uint8Array(buf), start + sections[name]![0]);
  return out;
}

export function unpackBaked(bytes: Uint8Array): BakedWorld {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== MAGIC) throw new Error('monde précalculé : format inconnu');
  const length = view.getUint32(4, true);
  const { sections } = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length))) as { sections: Record<string, [number, number]> };
  const start = 8 + length + ((4 - ((8 + length) % 4)) % 4);
  const world: Record<string, ArrayBuffer> = {};
  for (const [name, [from, size]] of Object.entries(sections)) world[name] = bytes.slice(start + from, start + from + size).buffer;
  return world;
}

// Les fichiers du dossier, quel que soit leur nom : Vite en donne l'adresse publiée (avec empreinte) en production.
const FILES = import.meta.glob('/src/assets/baked/*.bin', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/** L'adresse du fichier de cette variante pour le code d'aujourd'hui, ou `undefined` s'il n'a pas été fabriqué. */
export function bakedUrl(variant: string): string | undefined {
  const suffix = `/${variant}-${__BAKE_KEY__}.bin`;
  return Object.entries(FILES).find(([path]) => path.endsWith(suffix))?.[1];
}

/** Charge le monde précalculé de la variante ; `{}` s'il manque ou ne se lit pas : le monde se calcule alors. */
export async function loadBakedWorld(variant: string): Promise<BakedWorld> {
  const url = bakedUrl(variant);
  if (!url) return {};
  try {
    const response = await fetch(url);
    if (!response.ok || !response.body) return {};
    const bytes = new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    return unpackBaked(bytes);
  } catch (e) {
    console.warn('monde précalculé illisible, le monde se calcule', e);
    return {};
  }
}
