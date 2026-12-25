import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildRealBuildings, placedBuildings } from './real-buildings';
import { ROAD_HALF, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const mesh = (group: THREE.Group, name: string) => group.getObjectByName(`tremblant-${name}`) as THREE.InstancedMesh;

describe('maisons et commerces de Mont-Tremblant', () => {
  it('relève les bâtiments au bord des routes, surtout à Saint-Jovite', () => {
    const all = placedBuildings();
    expect(all.length).toBeGreaterThan(300);
    // Aucun ne mord sur la chaussée.
    for (const b of all) expect(layout.nearestRoad(b.x, b.z).dist, `${b.x}, ${b.z}`).toBeGreaterThan(ROAD_HALF + 2);
  });

  it('bâtit chacun hors des lieux déjà posés, et réserve son emprise au décor', () => {
    const church = { x: 0, z: 0, r: 0 };
    const clearings = [church];
    const group = drain(buildRealBuildings(layout, clearings));
    expect(mesh(group, 'walls').count).toBeGreaterThan(300);
    expect(clearings.length).toBe(1 + mesh(group, 'walls').count);
    // Un toit par bâtiment : à deux pans ou plat ; deux pignons sous chaque toit à deux pans.
    expect(mesh(group, 'roofs').count + mesh(group, 'slabs').count).toBe(mesh(group, 'walls').count);
    expect(mesh(group, 'gables').count).toBe(mesh(group, 'roofs').count);
  });

  it('pose les pans sur le haut des murs, sans jour, et les pignons jusqu’au faîte', () => {
    const group = drain(buildRealBuildings(layout, []));
    const m = new THREE.Matrix4();
    const [at, turn, size] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    for (let i = 0; i < mesh(group, 'roofs').count; i++) {
      mesh(group, 'gables').getMatrixAt(i, m);
      m.decompose(at, turn, size);
      const top = at.y;
      const ridge = at.y + size.y;
      const span = size.z;
      mesh(group, 'roofs').getMatrixAt(i, m);
      m.decompose(at, turn, size);
      expect(at.y + size.y).toBeCloseTo(ridge, 3);
      // Le pan, à l'aplomb du mur, à la hauteur du mur.
      expect(at.y + size.y * (1 - span / size.z)).toBeCloseTo(top, 3);
    }
  });

  it('garnit les façades de détails dessinés de près seulement, sans ombres', () => {
    const group = drain(buildRealBuildings(layout, []));
    const details = group.children.filter((c) => c.name.startsWith('tremblant-bldg-')) as THREE.InstancedMesh[];
    expect(details.map((c) => c.name.replace('tremblant-bldg-', '')).sort()).toEqual(['box', 'dormer', 'pane', 'shop-cafe', 'shop-depanneur', 'shop-resto', 'window']);
    for (const c of details) {
      expect(c.userData.nearby).toBe(true);
      expect(c.castShadow).toBe(false);
      expect(c.count).toBeGreaterThan(0);
    }
    expect(details.find((c) => c.name.endsWith('window'))!.count).toBeGreaterThan(2000);
    for (const name of ['walls', 'roofs', 'slabs']) expect(mesh(group, name).userData.nearby).toBeFalsy();
    // Les pignons, cachés de loin par le débord, restent un seul lot près du cycliste.
    expect(mesh(group, 'gables').userData.nearby).toBe(true);
  });
});
