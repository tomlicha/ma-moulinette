import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildCityBuildings } from './city-buildings';
import { cityMouths, crossClearings } from './cross-streets';
import { SIDEWALK_OUT_M } from './street-layout';
import { WinterMask } from './winter';
import { cityStreetStretches } from './street-stretches';
import { ROAD_HALF, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const clearings: { x: number; z: number; r: number }[] = [];
const group = drain(buildCityBuildings(layout, clearings));
const mouths = cityMouths(layout, cityStreetStretches(layout));
const dressed = drain(buildCityBuildings(layout, crossClearings(layout, mouths), undefined, mouths));
const lot = (part: string) => group.getObjectByName(`city-${part}`) as THREE.InstancedMesh;

/** Les quatre coins de l'emprise au sol d'une instance, dans le monde. */
function footprint(mesh: THREE.InstancedMesh, i: number): THREE.Vector3[] {
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(i, m);
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox!;
  return [[min.x, min.z], [max.x, min.z], [max.x, max.z], [min.x, max.z]].map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(m));
}

describe('les immeubles de Montréal', () => {
  it('se dessinent en un maillage instancié par sorte de pièce', () => {
    expect(group.children.length).toBeLessThanOrEqual(17); // dix pièces, trois devantures, quatre murales
    for (const m of group.children) expect(m).toBeInstanceOf(THREE.InstancedMesh);
    for (const part of ['wall', 'trim', 'windows', 'door', 'stair', 'balcony']) expect(lot(part), part).toBeDefined();
    expect(new Set(group.children.map((c) => c.name)).size).toBe(group.children.length);
    expect(lot('wall').count).toBeGreaterThan(1000);
  });

  it('réservent au décor une emprise par immeuble', () => {
    expect(group.userData.buildings).toBeGreaterThan(600);
    expect(clearings).toHaveLength(group.userData.buildings);
  });

  it('ne posent ni mur, ni escalier, ni balcon près d’une route', () => {
    for (const [part, clear] of [['wall', ROAD_HALF + 2], ['stair', ROAD_HALF + 1], ['balcony', ROAD_HALF + 1]] as const) {
      const mesh = lot(part);
      for (let i = 0; i < mesh.count; i++) {
        for (const c of footprint(mesh, i)) expect(layout.nearestRoad(c.x, c.z).dist, `${part} ${i} en ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`).toBeGreaterThan(clear);
      }
    }
  });

  it('portent des devantures et des murales', () => {
    const lot = (part: string) => dressed.getObjectByName(`city-${part}`) as THREE.InstancedMesh;
    for (const part of ['shopDepanneur', 'shopCafe', 'shopResto', 'mural0', 'mural1', 'mural2', 'mural3']) expect(lot(part), part).toBeDefined();
    const fronts = dressed.userData.storefronts as { kind: string }[];
    expect(fronts.filter((f) => f.kind === 'depanneur').length).toBeGreaterThanOrEqual(4);
    expect(lot('shopDepanneur').count + lot('shopCafe').count + lot('shopResto').count).toBe(fronts.length);
    const painted = [0, 1, 2, 3].reduce((n, k) => n + lot(`mural${k}`).count, 0);
    expect(painted).toBeGreaterThanOrEqual(8);
    expect(painted).toBeLessThanOrEqual(40);
  });

  it('gardent les murales et les devantures lisibles à l’ombre', () => {
    const material = (part: string) => (dressed.getObjectByName(`city-${part}`) as THREE.InstancedMesh).material as THREE.MeshStandardNodeMaterial;
    expect(material('mural0').emissiveNode).toBeTruthy();
    expect(material('shopCafe').emissiveNode).toBeTruthy();
    expect(material('wall').emissiveNode).toBeFalsy();
  });

  it('marquent les détails à ne dessiner que de près', () => {
    for (const m of group.children) expect(m.userData.nearby, m.name).toBe(['city-door', 'city-stair', 'city-balcony', 'city-lawn', 'city-fence', 'city-hedge'].includes(m.name));
  });

  it('gardent le budget de triangles : moins de 500 000 pour toute la ville hors détails', () => {
    const far = (group.children as THREE.InstancedMesh[]).filter((m) => !m.userData.nearby);
    const tris = far.reduce((n, m) => n + (m.count * m.geometry.getAttribute('position').count) / 3, 0);
    expect(tris).toBeLessThan(500_000);
  });

  it('ne bâtit rien sur une emprise déjà prise', () => {
    const first = footprint(lot('wall'), 0)[0]!;
    const again = drain(buildCityBuildings(layout, [{ x: first.x, z: first.z, r: 80 }]));
    expect(again.userData.buildings).toBeLessThan(group.userData.buildings);
  });

  it('ne bâtit rien sans le circuit de Montréal', () => {
    const none = drain(buildCityBuildings({ network: { edges: new Map() } } as unknown as WorldLayout, []));
    expect(none.children).toHaveLength(0);
  });
});

describe('les jardins de la ville', () => {
  it('restent au-delà du trottoir', () => {
    for (const part of ['lawn', 'fence', 'hedge']) {
      const mesh = lot(part);
      expect(mesh.count, part).toBeGreaterThan(20);
      for (let i = 0; i < mesh.count; i++) {
        for (const c of footprint(mesh, i)) expect(layout.nearestRoad(c.x, c.z).dist, `${part} ${i}`).toBeGreaterThan(SIDEWALK_OUT_M - 0.3);
      }
    }
  });
});

describe('les immeubles en hiver', () => {
  const winter = WinterMask.of(layout, true);
  const snowed = drain(buildCityBuildings(layout, [], winter));

  it('pendent des guirlandes qui brillent, et plantent des bonshommes', () => {
    const mesh = (part: string) => snowed.getObjectByName(`city-${part}`) as THREE.InstancedMesh;
    expect(mesh('lights').count).toBeGreaterThan(50);
    expect(mesh('snowman').count).toBeGreaterThan(10);
    expect((mesh('lights').material as THREE.MeshStandardNodeMaterial).emissiveNode).toBeTruthy();
    // La neige ne se pose pas sur les ampoules.
    expect((mesh('lights').material as THREE.Material).userData.snow).toBeUndefined();
  });

  it('n’en ont aucun hors saison', () => {
    expect(group.getObjectByName('city-lights')).toBeUndefined();
    expect(group.getObjectByName('city-snowman')).toBeUndefined();
  });
});
