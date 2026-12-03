import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { TREMBLANT_LIFTS, TREMBLANT_PISTES } from '../../domain/course/courses/tremblant-mountain-data';
import { drain } from '../../shared/util/background';
import { buildSkiArea } from './ski-area';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);

describe('domaine skiable du mont Tremblant', () => {
  const group = drain(buildSkiArea(layout));
  const meshes = group.children as THREE.Mesh[];

  it('relève les pistes et les remontées d’OpenStreetMap, dont la télécabine', () => {
    expect(TREMBLANT_PISTES.length).toBeGreaterThan(80);
    expect(TREMBLANT_LIFTS.map((l) => l.name)).toContain('Télécabine Express');
  });

  it('pose les pistes sur le relief, juste au-dessus du sol', () => {
    const pos = meshes[0]!.geometry.getAttribute('position');
    expect(pos.count).toBeGreaterThan(1000);
    for (let i = 0; i < pos.count; i += 97) {
      const above = pos.getY(i) - layout.groundY(pos.getX(i), pos.getZ(i));
      expect(above).toBeGreaterThan(1);
      expect(above).toBeLessThan(2);
    }
  });

  it('dresse les pylônes, tend les câbles et y pend des cabines rouges', () => {
    const lots = meshes.filter((m): m is THREE.InstancedMesh => m instanceof THREE.InstancedMesh);
    // Pylônes, bras, câbles, cabines, sièges, gares, toits.
    expect(lots).toHaveLength(7);
    for (const l of lots) expect(l.count).toBeGreaterThan(10);
  });
});
