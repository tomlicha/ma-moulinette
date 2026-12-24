import * as THREE from 'three/webgpu';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import type { Steps } from '../../shared/util/background';
import { coverWithSnow, ROOF_SNOW } from './snow-cover';
import { STREET_SHADOWS, streetGeometry } from './street-parts';
import { streetItems, type StreetPart, type StreetPlacement } from './street-layout';
import type { WinterMask } from './winter';
import { ROAD_HALF, type WorldLayout } from './world-layout';

/**
 * La rue des tronçons de ville de Montréal : voitures garées et mobilier (`street-layout.ts`, `street-parts.ts`), un
 * maillage instancié par sorte d'objet, dessiné autour du cycliste. Le sol de la rue est dans `world.ts`.
 */

/** Rien à moins de cette distance du bout d'une route (les carrefours), en m. */
const JUNCTION_CLEAR_M = 22;
/** Aucun objet dont le milieu est plus près que cela d'un axe, le sien ou celui d'une autre route, en m. */
const AXIS_CLEAR_M = 4.4;
/** Aucun coin d'un objet plus près que cela d'un axe : au creux d'un virage, ses bouts mordraient sur la chaussée. */
const CORNER_CLEAR_M = ROAD_HALF + 0.1;
/** Maille de la grille des immeubles, en m. */
const CELL_M = 64;

/** Un tronçon de rue : la route `edge` de `from` à `to`. */
export interface StreetStretch {
  edge: string;
  from: number;
  to: number;
}

/** Les tronçons de ville des routes d'une ville (`RealRegion.city`), sans les abords des carrefours. */
export function cityStreetStretches(layout: WorldLayout): StreetStretch[] {
  const city = new Set(layout.regions.flatMap((r) => r.def.city?.edges ?? []));
  return layout.network.landmarks.flatMap((l) => {
    if (l.kind !== 'stretch' || l.character !== 'town' || !city.has(l.edge)) return [];
    const length = layout.network.edges.get(l.edge)!.lengthM;
    const from = Math.max(l.from, JUNCTION_CLEAR_M);
    const to = Math.min(l.to, length - JUNCTION_CLEAR_M);
    return to > from ? [{ edge: l.edge, from, to }] : [];
  });
}

/** La route `edge`, de `s0` à `s1`, est-elle tout entière dans une de ces rues ? */
export function inStreet(stretches: readonly StreetStretch[], edge: string, s0: number, s1 = s0): boolean {
  return stretches.some((t) => t.edge === edge && s0 >= t.from && s1 <= t.to);
}

/** Un point est-il à plus de `r` de toutes les emprises ? Les immeubles sont rangés par case. */
function outsideBuildings(buildings: readonly CityBuilding[]): (x: number, z: number, r: number) => boolean {
  const cells = new Map<string, CityBuilding[]>();
  for (const b of buildings) {
    const reach = Math.hypot(b.w, b.d) / 2 + 3;
    for (let i = Math.floor((b.x - reach) / CELL_M); i <= Math.floor((b.x + reach) / CELL_M); i++) {
      for (let j = Math.floor((b.z - reach) / CELL_M); j <= Math.floor((b.z + reach) / CELL_M); j++) {
        const key = `${i},${j}`;
        const list = cells.get(key);
        if (list) list.push(b);
        else cells.set(key, [b]);
      }
    }
  }
  return (x, z, r) =>
    !(cells.get(`${Math.floor(x / CELL_M)},${Math.floor(z / CELL_M)}`) ?? []).some((b) => {
      const dx = x - b.x;
      const dz = z - b.z;
      const c = Math.cos(b.angle);
      const s = Math.sin(b.angle);
      return Math.abs(dx * c + dz * s) < b.w / 2 + r && Math.abs(-dx * s + dz * c) < b.d / 2 + r;
    });
}

/** Les rues par étapes, un tronçon puis une sorte d'objet à la fois. `buildings` : les immeubles posés ; `taken` : ce qui y est déjà planté (le décor de Noël). */
export function* buildCityStreets(layout: WorldLayout, buildings: readonly CityBuilding[], winter?: WinterMask, taken: readonly { x: number; z: number; r: number }[] = []): Steps<THREE.Group> {
  const group = new THREE.Group();
  const clear = outsideBuildings(buildings);
  const free = (x: number, z: number, r: number) => clear(x, z, r) && layout.nearestRoad(x, z).dist >= AXIS_CLEAR_M;
  const parts = new Map<StreetPart, StreetPlacement[]>();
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
    for (const item of streetItems(street, free)) {
      let same = parts.get(item.part);
      if (!same) parts.set(item.part, (same = []));
      same.push(item);
    }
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
    const placed = items.filter((p) => {
      stand(p);
      local.copy(dummy.matrix).invert();
      const occupied = taken.some((t) => {
        if ((t.x - p.x) ** 2 + (t.z - p.z) ** 2 > 36) return false;
        corner.set(t.x, p.y, t.z).applyMatrix4(local);
        return corner.x > min.x - t.r && corner.x < max.x + t.r && corner.z > min.z - t.r && corner.z < max.z + t.r;
      });
      if (occupied) return false;
      return [[min.x, min.z], [max.x, min.z], [max.x, max.z], [min.x, max.z]].every(([x, z]) => {
        corner.set(x!, 0, z!).applyMatrix4(dummy.matrix);
        return layout.nearestRoad(corner.x, corner.z).dist >= CORNER_CLEAR_M;
      });
    });
    const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.75 });
    if (winter) coverWithSnow(material, winter, ROOF_SNOW);
    const mesh = new THREE.InstancedMesh(geometry, material, placed.length);
    mesh.name = `street-${part}`;
    mesh.userData.nearby = true;
    mesh.castShadow = STREET_SHADOWS.has(part);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    for (const [i, p] of placed.entries()) {
      stand(p);
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.setHex(p.color));
    }
    group.add(mesh);
  }
  return group;
}
