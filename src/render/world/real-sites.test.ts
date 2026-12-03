import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildRealSites, SITE_RADIUS_M } from './real-sites';
import { buildBridges } from './bridges';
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

  it('les lisses des glissières se suivent sans marche, en montée comme en descente', () => {
    const roadside = drain(buildRoadside(layout));
    const lots = roadside.children.flatMap((o) => (o instanceof THREE.Group ? o.children : [])).filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh);
    // Les lisses : le deuxième lot (après les poteaux), une par côté et par poteau, de gauche et de droite en alternance.
    const rails = lots[1]!;
    const m = new THREE.Matrix4();
    const ends = (i: number) => {
      rails.getMatrixAt(i, m);
      return [new THREE.Vector3(0.08, 0.6, -0.5).applyMatrix4(m), new THREE.Vector3(0.08, 0.6, 0.5).applyMatrix4(m)] as const;
    };
    let joints = 0;
    let steep = 0;
    for (let i = 0; i + 2 < rails.count; i++) {
      const [, end] = ends(i);
      const [start, next] = ends(i + 2);
      // Deux lisses voisines (même côté, poteaux qui se suivent) : la fin de l'une rejoint le début de l'autre.
      if (Math.hypot(end.x - start.x, end.z - start.z) > 1) continue;
      joints++;
      if (Math.abs(next.y - start.y) > 0.2) steep++;
      expect(Math.abs(end.y - start.y)).toBeLessThan(0.03);
    }
    expect(joints).toBeGreaterThan(1000);
    // La 117 monte et descend à 7 % : des lisses en pente, pas seulement du plat.
    expect(steep).toBeGreaterThan(50);
  });

  it('pose un tablier et deux parapets sur chaque pont, et creuse le lit de la rivière dessous', () => {
    const bridges = COL_DES_ERABLES.landmarks.filter((l) => l.kind === 'bridge');
    const group = drain(buildBridges(layout));
    const [decks, parapets] = group.children as THREE.InstancedMesh[];
    expect(decks!.count).toBeGreaterThan(bridges.length * 5);
    expect(parapets!.count).toBe(2 * decks!.count);
    // Sous le pont de la Diable, le sol est au fond de la rivière, loin sous la chaussée.
    const diable = bridges.find((l) => l.kind === 'bridge' && l.name === 'Pont de la Diable')!;
    if (diable.kind !== 'bridge') throw new Error('pont');
    const e = COL_DES_ERABLES.edges.get(diable.edge)!;
    const p = e.pointAt((diable.from + diable.to) / 2);
    expect(layout.groundAlt(p.x, p.z)).toBeLessThan(e.altitudeAt((diable.from + diable.to) / 2) - 3);
  });
});
