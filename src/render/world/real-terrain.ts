import { ALPE_TERRAIN } from '../../domain/course/courses/alpe-dhuez-terrain';
import { MONTREAL_TERRAIN } from '../../domain/course/courses/montreal-terrain';
import { TREMBLANT_TERRAIN } from '../../domain/course/courses/tremblant-terrain';
import type { Heightmap } from '../../domain/course/heightmap';

/**
 * Relief mesuré des régions réelles, par identifiant de région. Importé par la seule vue 3D (chargée à la demande) : ces
 * grilles pèsent plusieurs dizaines de Kio, que le lancement de l'application n'a pas à payer.
 */
const REAL_TERRAIN: Record<string, readonly Heightmap[]> = {
  'alpe-dhuez': ALPE_TERRAIN,
  tremblant: TREMBLANT_TERRAIN,
  montreal: MONTREAL_TERRAIN,
};

/** Le relief mesuré de la région `regionId`, du plus fin au plus grossier ; `undefined` pour une région sans relief. */
export function realTerrainOf(regionId: string | undefined): readonly Heightmap[] | undefined {
  return regionId ? REAL_TERRAIN[regionId] : undefined;
}
