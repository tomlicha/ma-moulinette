import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { TREMBLANT_POWER, TREMBLANT_SPEEDS, TREMBLANT_STOPS, TREMBLANT_TRAIL } from '../../domain/course/courses/tremblant-roadside-data';
import { drain } from '../../shared/util/background';
import { Decor, DECOR_HIGH } from './decor';
import { buildTremblantRoadside, tremblantCutClearings } from './tremblant-roadside';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);

describe('bord des routes de Mont-Tremblant', () => {
  it('relève les lignes électriques, le P’tit Train du Nord et les limites de vitesse dans OpenStreetMap', () => {
    expect(TREMBLANT_POWER.length).toBeGreaterThan(3);
    expect(TREMBLANT_TRAIL.length).toBeGreaterThan(3);
    // La 117 à 90 km/h.
    expect(TREMBLANT_SPEEDS.some((v) => v.road === 'route117' && v.kmh === 90)).toBe(true);
  });

  it('dresse pylônes et conducteurs, cônes et ravitaillements aux demi-tours', () => {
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
    expect(group.children.length).toBeLessThan(30);
  });

  it('plante à chaque arrêt un panneau et sa ligne par sens, aux feux une potence, et une face par limite de vitesse', () => {
    const group = drain(buildTremblantRoadside(layout));
    const count = (name: string) => (group.getObjectByName(name) as THREE.InstancedMesh).count;
    const halts = TREMBLANT_STOPS.filter((s) => s.kind === 'stop').length;
    expect(count('stop-signs')).toBe(2 * halts);
    expect(count('stop-lines')).toBe(2 * halts);
    expect(count('traffic-lights')).toBe(2 * (TREMBLANT_STOPS.length - halts));
    for (const v of TREMBLANT_SPEEDS) expect(count(`speed-${v.kmh}`)).toBeGreaterThan(0);
  });

  it('ne laisse pousser aucun arbre dans les tranchées de roc de la voie rapide', () => {
    const rocks = drain(buildTremblantRoadside(layout)).children.find(
      (o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && o.geometry.type === 'DodecahedronGeometry',
    )!;
    const inverses = Array.from({ length: rocks.count }, (_, i) => {
      const m = new THREE.Matrix4();
      rocks.getMatrixAt(i, m);
      return { at: new THREE.Vector3().setFromMatrixPosition(m), inverse: m.clone().invert() };
    });
    const decor = new Decor(layout, DECOR_HIGH, 200, 80, tremblantCutClearings(layout));
    const p = new THREE.Vector3();
    let trees = 0;
    let inRock = 0;
    for (let i = 0; i < inverses.length; i += 60) {
      decor.prime(inverses[i]!.at.x, inverses[i]!.at.z);
      const chunks = (decor as unknown as { chunks: Map<number, { fir: { matrices: number[] }; leaf: { matrices: number[] } }> }).chunks;
      for (const c of chunks.values()) {
        for (const m of [c.fir.matrices, c.leaf.matrices]) {
          for (let k = 0; k < m.length; k += 16) {
            trees++;
            const hit = inverses.some(({ at, inverse }) => {
              if (Math.hypot(m[k + 12]! - at.x, m[k + 14]! - at.z) > 8) return false;
              p.set(m[k + 12]!, at.y, m[k + 14]!).applyMatrix4(inverse);
              return Math.hypot(p.x, p.z) < 1;
            });
            if (hit) inRock++;
          }
        }
      }
    }
    expect(trees).toBeGreaterThan(500);
    expect(inRock).toBe(0);
  }, 60_000);
});
