import type * as THREE from 'three/webgpu';
import { bakeChristmas } from './baked-christmas';
import { bakeTerrain } from './baked-terrain';
import { bakeCityBuildings, bakeCityStreets } from './baked-city';
import { bakeRibbons } from './baked-ribbons';
import { bakeRoadside } from './baked-roadside';
import { bakeSpots } from './baked-spots';
import type { BakedWorld, BakeSink } from './baked-world';

/**
 * Ce qui écrit le monde précalculé : branché sur `WorldOptions.capture` par `npm run bake` (`tools/bake/`) et par les
 * tests, jamais par l'application. Rien de ce fichier n'est donc livré au cycliste.
 */
export function bakeSink(into: BakedWorld): BakeSink {
  return {
    cityBuildings: (group, added) => (into.cityBuildings = bakeCityBuildings(group, added)),
    cityStreets: (group) => (into.cityStreets = bakeCityStreets(group)),
    tremblantLife: (spots) => (into.tremblantLife = bakeSpots(spots)),
    roadside: (group: THREE.Group) => (into.roadside = bakeRoadside(group)),
    tremblantRoadside: (group: THREE.Group) => (into.tremblantRoadside = bakeRibbons(group.userData.ribbons)),
    christmas: (layout) => (into.christmas = bakeChristmas(layout)),
    terrain: (grid) => (into.terrain = bakeTerrain(grid)),
  };
}
