import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildRealSites, SITE_RADIUS_M } from './real-sites';
import { buildRoadside } from './roadside';
import { ROAD_HALF, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);

describe('lieux réels des vraies routes', () => {
  const clearings: { x: number; z: number; r: number }[] = [];
  const group = drain(buildRealSites(layout, clearings));

  it('pose chaque bâtiment hors de la chaussée, et rien ne pousse sur son emprise', () => {
    const buildings = COL_DES_ERABLES.landmarks.filter((l) => l.kind === 'site' && SITE_RADIUS_M[l.model] > 0);
    expect(buildings.length).toBeGreaterThan(8);
    expect(clearings).toHaveLength(buildings.length);
    for (const c of clearings) expect(layout.nearestRoad(c.x, c.z).dist).toBeGreaterThan(ROAD_HALF + 3);
    // Tous les bâtiments fondus en un seul maillage, plus les panneaux d'entrée et leurs mâts.
    const meshes = group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh);
    expect(meshes.length).toBeGreaterThan(1);
  });

  it('dresse les panneaux d’entrée au bord de la route, deux faces dos à dos', () => {
    const entries = COL_DES_ERABLES.landmarks.filter((l) => l.kind === 'site' && l.model.startsWith('entry'));
    // Deux panneaux et deux mâts par entrée, en plus du maillage des bâtiments.
    expect(group.children.length).toBe(1 + 4 * entries.length);
    for (const o of group.children.slice(0, -1)) {
      const d = layout.nearestRoad(o.position.x, o.position.z).dist;
      expect(d).toBeGreaterThan(ROAD_HALF);
      expect(d).toBeLessThan(ROAD_HALF + 5);
    }
  });

  it('le bord des routes se construit avec les tronçons (voie rapide, ville, parc)', () => {
    const roadside = drain(buildRoadside(layout));
    // Glissières de la 117 (poteaux, lisses), poteaux et lampadaires des rues : des instances posées.
    const lots = roadside.children.flatMap((o) => (o instanceof THREE.Group ? o.children : [])).filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh);
    expect(lots.length).toBe(4);
    for (const m of lots) expect(m.count).toBeGreaterThan(100);
  });
});
