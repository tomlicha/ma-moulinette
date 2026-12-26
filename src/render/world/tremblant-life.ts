import * as THREE from 'three/webgpu';
import type { Steps } from '../../shared/util/background';
import { coverWithSnow, ROOF_SNOW } from './snow-cover';
import { tremblantCountryside } from './tremblant-countryside';
import { lifeGeometry } from './tremblant-life-parts';
import { LIFE_RADIUS, TremblantGround, type Circle, type LifePart, type LifeSpot } from './tremblant-spots';
import { tremblantVillage } from './tremblant-village';
import type { WinterMask } from './winter';
import type { WorldLayout } from './world-layout';

/**
 * La rue vivante de Mont-Tremblant : les villages et le bord des routes garnis, un maillage instancié par sorte.
 * `group.userData.clearings` : où le décor ne doit rien planter.
 */

/** Du jeu autour d'un objet pour la couronne d'un arbre, en m. */
const TREE_MARGIN_M = 1.6;
/** Sur le trottoir, où aucun arbre ne pousse de toute façon. */
const ON_SIDEWALK: ReadonlySet<LifePart> = new Set<LifePart>(['bush', 'firpot']);

/** Les emplacements, ce qui coûte : où se posent les objets du village et du bord des routes (précalculables). */
export function* tremblantLifeSpots(layout: WorldLayout, winter?: WinterMask, taken: readonly Circle[] = []): Steps<LifeSpot[]> {
  if (!layout.network.edges.has('tremblant-station')) return [];
  const ground = new TremblantGround(layout, taken);
  yield* tremblantVillage(ground, layout, (x, z) => winter?.at(x, z) ?? 0);
  yield* tremblantCountryside(ground, layout);
  return ground.spots;
}

/** Les maillages instanciés d'après les emplacements, un par sorte, et les emprises où le décor ne plante rien. */
export function* tremblantLifeGroup(spots: readonly LifeSpot[], winter?: WinterMask): Steps<THREE.Group> {
  const group = new THREE.Group();
  group.userData.clearings = [] as Circle[];
  const byPart = new Map<LifePart, LifeSpot[]>();
  for (const spot of spots) {
    const list = byPart.get(spot.part);
    if (list) list.push(spot);
    else byPart.set(spot.part, [spot]);
  }
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (const [part, spots] of byPart) {
    yield;
    const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.8, side: part === 'canoes' ? THREE.DoubleSide : THREE.FrontSide });
    if (winter) coverWithSnow(material, winter, ROOF_SNOW);
    const mesh = new THREE.InstancedMesh(lifeGeometry(part), material, spots.length);
    mesh.name = `tremblant-${part}`;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    spots.forEach((s, i) => {
      dummy.position.set(s.x, s.y - 0.02, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(s.color));
    });
    group.add(mesh);
  }
  group.userData.clearings = spots.filter((s) => !ON_SIDEWALK.has(s.part)).map((s) => ({ x: s.x, z: s.z, r: LIFE_RADIUS[s.part] + TREE_MARGIN_M }));
  return group;
}

export function* buildTremblantLife(layout: WorldLayout, winter?: WinterMask, taken: readonly Circle[] = []): Steps<THREE.Group> {
  return yield* tremblantLifeGroup(yield* tremblantLifeSpots(layout, winter, taken), winter);
}
