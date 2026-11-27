import { ALPE_TERRAIN } from '../../domain/course/courses/alpe-dhuez-terrain';
import type { Heightmap } from '../../domain/course/heightmap';

/**
 * Relief mesuré des mondes réels, par identifiant de monde. Importé par la seule vue 3D (chargée à la demande) : ces
 * grilles pèsent plusieurs dizaines de Kio, que le lancement de l'application n'a pas à payer.
 */
const REAL_TERRAIN: Record<string, readonly Heightmap[]> = {
  'alpe-dhuez': ALPE_TERRAIN,
};

/** Le relief mesuré du monde `worldId`, du plus fin au plus grossier ; `undefined` pour un monde inventé. */
export function realTerrainOf(worldId: string | undefined): readonly Heightmap[] | undefined {
  return worldId ? REAL_TERRAIN[worldId] : undefined;
}
