import type * as THREE from 'three/webgpu';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import { bakeInstances, inflateInstances } from './baked-instances';
import type { PartName } from './city-layout';
import { cityMesh } from './city-buildings';
import { streetMesh } from './city-streets';
import type { StreetPart } from './street-layout';
import type { Storefront } from './storefronts';
import type { WinterMask } from './winter';

/**
 * Montréal précalculé (prototype) : les immeubles et les objets des rues, écrits une fois par `tools/bake/` puis relus
 * par `buildWorldSteps` au lieu d'être recalculés. La variante de saison est celle du fichier (`baked-world.ts`).
 */

type Clearing = { x: number; z: number; r: number };
const partOf = (m: THREE.InstancedMesh) => m.name.replace(/^(city|street)-/, '');

interface BuildingsExtras {
  footprints: CityBuilding[];
  storefronts: (Omit<Storefront, 'building'> & { building: number })[];
  added: Clearing[];
}

/** `added` : les emprises que la construction a ajoutées à celles du monde. */
export function bakeCityBuildings(group: THREE.Group, added: Clearing[]): ArrayBuffer {
  const footprints = group.userData.footprints as CityBuilding[];
  const storefronts = (group.userData.storefronts as Storefront[]).map((s) => ({ ...s, building: footprints.indexOf(s.building) }));
  const extras: BuildingsExtras = { footprints, storefronts, added };
  return bakeInstances(group, partOf, extras);
}

/** Les immeubles relus. Les emprises ajoutées vont dans `clearings`. */
export function inflateCityBuildings(buffer: ArrayBuffer, winter: WinterMask | undefined, clearings: Clearing[]): THREE.Group {
  const { group, extras } = inflateInstances(buffer, (part, count) => cityMesh(part as PartName, count, winter));
  const e = extras as BuildingsExtras;
  clearings.push(...e.added);
  group.userData.buildings = e.footprints.length;
  group.userData.footprints = e.footprints;
  group.userData.storefronts = e.storefronts.map((s) => ({ ...s, building: e.footprints[s.building]! }));
  return group;
}

export function bakeCityStreets(group: THREE.Group): ArrayBuffer {
  return bakeInstances(group, partOf, {});
}

export function inflateCityStreets(buffer: ArrayBuffer, winter: WinterMask | undefined): THREE.Group {
  return inflateInstances(buffer, (part, count) => streetMesh(part as StreetPart, count, winter)).group;
}
