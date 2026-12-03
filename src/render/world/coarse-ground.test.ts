import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { CoarseGround, MAX_SINK_M } from './coarse-ground';
import { CHUNK_M, Terrain } from './terrain';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const coarse = new CoarseGround(layout);
const station = layout.network.edges.get('tremblant-station')!.sample(500)[0]!;

describe('sol en maille grossière', () => {
  it('donne la hauteur du maillage grossier que dessine le terrain', () => {
    // Un morceau sans route autour : toujours en maille grossière.
    let x = station.x;
    while (layout.nearestRoad((Math.floor(x / CHUNK_M) + 0.5) * CHUNK_M, (Math.floor(station.z / CHUNK_M) + 0.5) * CHUNK_M).dist < 200) x += CHUNK_M;
    const z = station.z;
    const terrain = drain(Terrain.build(layout, 200));
    terrain.prime(x, z);
    expect(terrain.covers(x, z)).toBe(true);
    expect(terrain.covers(x + 5000, z)).toBe(false);
    const i = Math.floor(x / CHUNK_M);
    const j = Math.floor(z / CHUNK_M);
    const meshes = terrain.group.children as THREE.Mesh[];
    const ray = new THREE.Raycaster();
    terrain.group.updateMatrixWorld(true);
    for (const [u, v] of [[0.13, 0.21], [0.52, 0.77], [0.91, 0.44]]) {
      const px = (i + u!) * CHUNK_M;
      const pz = (j + v!) * CHUNK_M;
      ray.set(new THREE.Vector3(px, 5000, pz), new THREE.Vector3(0, -1, 0));
      const drawn = ray.intersectObjects(meshes, false)[0]!.point.y;
      expect(coarse.heightAt(px, pz)).toBeCloseTo(drawn, 1);
      expect(coarse.standY(px, pz, layout.groundY(px, pz))).toBeCloseTo(drawn, 1);
    }
  });

  it('le long d’une route, n’enfonce jamais de plus que la tolérance', () => {
    for (let dx = -60; dx <= 60; dx += 7) {
      const exact = layout.groundY(station.x + dx, station.z + 30);
      const y = coarse.standY(station.x + dx, station.z + 30, exact);
      expect(y).toBeLessThanOrEqual(exact);
      expect(y).toBeGreaterThanOrEqual(exact - MAX_SINK_M);
    }
  });
});
