import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildRealBuildings, placedBuildings } from './real-buildings';
import { ROAD_HALF, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);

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
    const walls = group.children[0] as THREE.InstancedMesh;
    expect(walls.count).toBeGreaterThan(300);
    expect(clearings.length).toBe(1 + walls.count);
    // Un toit par bâtiment : à deux pans ou plat.
    const roofs = (group.children.slice(1) as THREE.InstancedMesh[]).reduce((n, m) => n + m.count, 0);
    expect(roofs).toBe(walls.count);
  });
});
