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
 * par `buildWorldSteps` au lieu d'être recalculés. Une variante par saison : l'hiver change les toits et le mobilier
 * (`variant`), et la relecture d'une autre variante est refusée (on recalcule alors).
 */

export interface BakedWorld {
  cityBuildings?: ArrayBuffer;
  cityStreets?: ArrayBuffer;
}

type Clearing = { x: number; z: number; r: number };
const partOf = (m: THREE.InstancedMesh) => m.name.replace(/^(city|street)-/, '');

interface BuildingsExtras {
  variant: string;
  footprints: CityBuilding[];
  storefronts: (Omit<Storefront, 'building'> & { building: number })[];
  added: Clearing[];
}

/** `winter` : la variante ; `added` : les emprises que la construction a ajoutées à celles du monde. */
export function bakeCityBuildings(group: THREE.Group, variant: string, added: Clearing[]): ArrayBuffer {
  const footprints = group.userData.footprints as CityBuilding[];
  const storefronts = (group.userData.storefronts as Storefront[]).map((s) => ({ ...s, building: footprints.indexOf(s.building) }));
  const extras: BuildingsExtras = { variant, footprints, storefronts, added };
  return bakeInstances(group, partOf, extras);
}

/** Les immeubles relus, ou `undefined` si le fichier est d'une autre variante. Les emprises ajoutées vont dans `clearings`. */
export function inflateCityBuildings(buffer: ArrayBuffer, variant: string, winter: WinterMask | undefined, clearings: Clearing[]): THREE.Group | undefined {
  const { group, extras } = inflateInstances(buffer, (part, count) => cityMesh(part as PartName, count, winter));
  const e = extras as BuildingsExtras;
  if (e.variant !== variant) return undefined;
  clearings.push(...e.added);
  group.userData.buildings = e.footprints.length;
  group.userData.footprints = e.footprints;
  group.userData.storefronts = e.storefronts.map((s) => ({ ...s, building: e.footprints[s.building]! }));
  return group;
}

export function bakeCityStreets(group: THREE.Group, variant: string): ArrayBuffer {
  return bakeInstances(group, partOf, { variant });
}

export function inflateCityStreets(buffer: ArrayBuffer, variant: string, winter: WinterMask | undefined): THREE.Group | undefined {
  const { group, extras } = inflateInstances(buffer, (part, count) => streetMesh(part as StreetPart, count, winter));
  return (extras as { variant: string }).variant === variant ? group : undefined;
}
