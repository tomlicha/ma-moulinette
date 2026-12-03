import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { TREMBLANT_POWER, TREMBLANT_SPEEDS, TREMBLANT_TRAIL } from '../../domain/course/courses/tremblant-roadside-data';
import { drain } from '../../shared/util/background';
import { buildTremblantRoadside } from './tremblant-roadside';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);

describe('bord des routes de Mont-Tremblant', () => {
  it('relève les lignes électriques, le P’tit Train du Nord et les limites de vitesse dans OpenStreetMap', () => {
    expect(TREMBLANT_POWER.length).toBeGreaterThan(3);
    expect(TREMBLANT_TRAIL.length).toBeGreaterThan(3);
    // La 117 à 90 km/h.
    expect(TREMBLANT_SPEEDS.some((v) => v.road === 'route117' && v.kmh === 90)).toBe(true);
  });

  it('dresse pylônes et conducteurs, boîtes aux lettres, cônes et ravitaillements aux demi-tours', () => {
    const group = drain(buildTremblantRoadside(layout));
    const lots = group.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh);
    const [towers, , wires] = lots;
    expect(towers!.count).toBeGreaterThan(100);
    expect(wires!.count).toBeGreaterThan(2 * towers!.count);
    // Trois demi-tours : 24 cônes et deux tables chacun.
    const counts = lots.map((m) => m.count);
    expect(counts).toContain(72);
    expect(counts).toContain(6);
    // Peu d'objets à dessiner : les panneaux, plus une poignée de maillages.
    expect(group.children.length).toBeLessThan(2 * TREMBLANT_SPEEDS.length + 40 + 20);
  });
});
