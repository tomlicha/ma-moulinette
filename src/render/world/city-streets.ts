import * as THREE from 'three/webgpu';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import type { Steps } from '../../shared/util/background';
import { inAlley, inCrossStreet, outsideBuildings, type Alley, type Mouth } from './cross-streets';
import { alleyItems, junctionItems } from './junction-items';
import { coverWithSnow, ROOF_SNOW } from './snow-cover';
import type { Storefront } from './storefronts';
import { STREET_SHADOWS, streetGeometry } from './street-parts';
import { RADIUS, streetItemsSteps, type StreetPart, type StreetPlacement } from './street-layout';
import { cityStreetStretches } from './street-stretches';
import { terraceItems } from './terraces';
import type { WinterMask } from './winter';
import { winterItemsSteps } from './winter-street';
import { ROAD_HALF, type WorldLayout } from './world-layout';

/**
 * La rue des tronçons de ville de Montréal : voitures garées et mobilier (`street-layout.ts`), objets des carrefours et
 * des ruelles (`junction-items.ts`), leurs formes (`street-parts.ts`), un maillage instancié par sorte d'objet, dessiné autour du cycliste. Le sol de la rue est dans `world.ts`.
 */

/** Aucun objet dont le milieu est plus près que cela d'un axe, le sien ou celui d'une autre route, en m. */
const AXIS_CLEAR_M = 4.4;
/** Aucun coin d'un objet plus près que cela d'un axe : au creux d'un virage, ses bouts mordraient sur la chaussée. */
const CORNER_CLEAR_M = ROAD_HALF + 0.1;
/** Objets filtrés ou posés entre deux `yield`. */
const ITEMS_PER_STEP = 64;
/** Ce que la neige ne recouvre pas : la neige elle-même, et les engins qui l'enlèvent. */
const NO_SNOW: ReadonlySet<StreetPart> = new Set<StreetPart>(['snowbank', 'plow', 'chenillette', 'stopline']);

/** Le maillage instancié d'une sorte d'objet de rue, vide : celui de la construction comme celui des maillages précalculés. */
export function streetMesh(part: StreetPart, count: number, winter?: WinterMask): THREE.InstancedMesh {
  const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.75 });
  if (winter && !NO_SNOW.has(part)) coverWithSnow(material, winter, ROOF_SNOW);
  const mesh = new THREE.InstancedMesh(streetGeometry(part), material, count);
  mesh.name = `street-${part}`;
  mesh.userData.nearby = true;
  mesh.castShadow = STREET_SHADOWS.has(part);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Les rues par étapes, un tronçon puis une sorte d'objet à la fois. `buildings` : les immeubles posés ; `taken` : ce qui
 * y est déjà planté (le décor de Noël) ; `mouths`, `alleys` : les rues transversales et les ruelles ; `storefronts` : les
 * devantures, devant lesquelles se posent les terrasses.
 */
export function* buildCityStreets(
  layout: WorldLayout,
  buildings: readonly CityBuilding[],
  winter?: WinterMask,
  taken: readonly { x: number; z: number; r: number }[] = [],
  mouths: readonly Mouth[] = [],
  alleys: readonly Alley[] = [],
  storefronts: readonly Storefront[] = [],
  reserved: readonly { x: number; z: number; r: number }[] = [],
): Steps<THREE.Group> {
  const group = new THREE.Group();
  const clear = outsideBuildings(buildings);
  // Ni dans la fête d'un jour de course (`reserved`), ni devant le débouché d'une rue (et à quelques mètres de lui), ni en
  // travers d'une ruelle.
  const open = (x: number, z: number, r: number) => clear(x, z, r) && !reserved.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r) && layout.nearestRoad(x, z).dist >= AXIS_CLEAR_M && !inCrossStreet(mouths, x, z, r + 2.5) && !inAlley(layout, alleys, x, z, r + 0.5);
  // Les terrasses d'abord : le mobilier de la rue leur laisse la place.
  const terraces = terraceItems(layout, storefronts, (x, z) => clear(x, z, 0.3) && !inCrossStreet(mouths, x, z, 1.8) && !inAlley(layout, alleys, x, z, 1.8), (x, z) => winter?.at(x, z) ?? 0);
  const parts = new Map<StreetPart, StreetPlacement[]>();
  const add = (item: StreetPlacement) => {
    let same = parts.get(item.part);
    if (!same) parts.set(item.part, (same = []));
    same.push(item);
  };
  for (const { edge, from, to } of cityStreetStretches(layout)) {
    yield;
    const e = layout.network.edges.get(edge)!;
    const street = {
      from,
      to,
      pointAt: (s: number) => e.pointAt(s),
      headingAt: (s: number) => e.headingAt(s),
      heightAt: (s: number) => {
        const p = e.pointAt(s);
        return layout.y(e.altitudeAt(s), p.x, p.z);
      },
    };
    // L'hiver d'abord : les voitures et le mobilier laissent la place aux engins.
    const cold = winter?.active ? yield* winterItemsSteps(street, open, (x, z) => winter.at(x, z)) : [];
    const engines = cold.filter((c) => c.part !== 'snowbank');
    const free = (x: number, z: number, r: number) =>
      open(x, z, r) && !terraces.some((t) => Math.hypot(t.x - x, t.z - z) < r + 1.4) && !engines.some((c) => Math.hypot(c.x - x, c.z - z) < r + RADIUS[c.part]);
    for (const item of [...cold, ...(yield* streetItemsSteps(street, free))]) add(item);
  }
  yield;
  const crossing = new Map<StreetPart, StreetPlacement[]>();
  for (const item of [...junctionItems(layout, mouths), ...alleyItems(layout, alleys, clear), ...terraces]) {
    let same = crossing.get(item.part);
    if (!same) crossing.set(item.part, (same = []));
    same.push(item);
    if (!parts.has(item.part)) parts.set(item.part, []);
  }
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const color = new THREE.Color();
  const corner = new THREE.Vector3();
  for (const [part, items] of parts) {
    yield;
    const geometry = streetGeometry(part);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const stand = (p: StreetPlacement) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.pitch, p.yaw, 0);
      dummy.updateMatrix();
    };
    const local = new THREE.Matrix4();
    // Le filtre des coins et du décor ne vaut que pour la rue : un feu tend sa potence au-dessus de la chaussée.
    const along: StreetPlacement[] = [];
    for (const [n, p] of items.entries()) {
      if (n % ITEMS_PER_STEP === 0) yield;
      stand(p);
      local.copy(dummy.matrix).invert();
      const occupied = taken.some((t) => {
        if ((t.x - p.x) ** 2 + (t.z - p.z) ** 2 > 36) return false;
        corner.set(t.x, p.y, t.z).applyMatrix4(local);
        return corner.x > min.x - t.r && corner.x < max.x + t.r && corner.z > min.z - t.r && corner.z < max.z + t.r;
      });
      if (occupied) continue;
      const roomy = [[min.x, min.z], [max.x, min.z], [max.x, max.z], [min.x, max.z]].every(([x, z]) => {
        corner.set(x!, 0, z!).applyMatrix4(dummy.matrix);
        return layout.nearestRoad(corner.x, corner.z).dist >= CORNER_CLEAR_M;
      });
      if (roomy) along.push(p);
    }
    const placed = [...along, ...(crossing.get(part) ?? [])];
    const mesh = streetMesh(part, placed.length, winter);
    for (const [i, p] of placed.entries()) {
      if (i % ITEMS_PER_STEP === ITEMS_PER_STEP - 1) yield;
      stand(p);
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.setHex(p.color));
    }
    group.add(mesh);
  }
  return group;
}
