import alpeUrl from '../../assets/terrain/alpe-dhuez.bin?url';
import montrealUrl from '../../assets/terrain/montreal.bin?url';
import tremblantUrl from '../../assets/terrain/tremblant.bin?url';
import type { Heightmap } from '../../domain/course/heightmap';
import { unpackHeightmaps } from '../../domain/course/heightmap-file';

/**
 * Relief mesuré des régions réelles, par identifiant de région. Ce sont des fichiers binaires (`src/assets/terrain/`,
 * produits par `tools/routes/*-terrain.mjs`), chargés par la seule vue 3D avant de construire le monde : le lancement de
 * l'application ne les paie pas, et ils ne passent ni par l'analyse du code ni par la mémoire des tableaux JavaScript.
 */
const URLS: Record<string, string> = { 'alpe-dhuez': alpeUrl, tremblant: tremblantUrl, montreal: montrealUrl };

const loaded = new Map<string, readonly Heightmap[]>();
let loading: Promise<void> | undefined;

/** Pose le relief d'une région sans le télécharger : les tests et les outils qui lisent les fichiers eux-mêmes. */
export function registerRealTerrain(regionId: string, maps: readonly Heightmap[]): void {
  loaded.set(regionId, maps);
}

/** Identifiants des régions dont le relief existe. */
export const REAL_TERRAIN_IDS: readonly string[] = Object.keys(URLS);

/** Télécharge le relief de toutes les régions (une seule fois, même appelée plusieurs fois). À attendre avant `WorldLayout`. */
export function loadRealTerrain(fetchFile: (url: string) => Promise<ArrayBuffer> = fetchBuffer): Promise<void> {
  loading ??= Promise.all(
    Object.entries(URLS)
      .filter(([id]) => !loaded.has(id))
      .map(async ([id, url]) => {
        loaded.set(id, unpackHeightmaps(await fetchFile(url)));
      }),
  ).then(
    () => undefined,
    (e) => {
      loading = undefined; // un nouvel essai repart de zéro (réseau coupé au premier)
      throw e;
    },
  );
  return loading;
}

async function fetchBuffer(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`relief introuvable (${url}) : ${res.status}`);
  return res.arrayBuffer();
}

/**
 * Le relief mesuré de la région `regionId`, du plus fin au plus grossier ; `undefined` pour une région sans relief.
 * Lève une erreur si le relief n'est pas chargé (`loadRealTerrain`) : un monde construit sans lui serait plat, sans bruit.
 */
export function realTerrainOf(regionId: string | undefined): readonly Heightmap[] | undefined {
  if (!regionId || !(regionId in URLS)) return undefined;
  const maps = loaded.get(regionId);
  if (!maps) throw new Error(`Le relief de « ${regionId} » n'est pas chargé : appeler loadRealTerrain() avant de construire le monde.`);
  return maps;
}
