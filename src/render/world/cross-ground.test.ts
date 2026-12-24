import type * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { alleyLanes, crossAsphalt, crossSidewalks, crosswalks, surfaceY } from './cross-ground';
import { cityMouths, inCrossStreet } from './cross-streets';
import { cityStreetStretches } from './street-stretches';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const mouths = cityMouths(layout, cityStreetStretches(layout));
/** Les sommets d'une géométrie. */
function points(g: THREE.BufferGeometry) {
  const at = g.getAttribute('position');
  return Array.from({ length: at.count }, (_, i) => ({ x: at.getX(i), y: at.getY(i), z: at.getZ(i) }));
}

describe('le sol des rues transversales', () => {
  it('pose la chaussée de chaque rue sur le sol, sans jamais passer dessous', () => {
    const g = crossAsphalt(layout, mouths);
    expect(Object.keys(g.attributes).sort()).toEqual(['normal', 'position', 'roadUv']);
    const all = points(g);
    expect(all.length).toBeGreaterThan(mouths.length * 16);
    for (const p of all) {
      expect(inCrossStreet(mouths, p.x, p.z, 0.3), `${p.x} ${p.z}`).toBe(true);
      expect(p.y, `${p.x} ${p.z}`).toBeGreaterThan(layout.groundY(p.x, p.z) - 0.02);
    }
    const n = g.getAttribute('normal');
    for (let i = 0; i < n.count; i += 7) expect(n.getY(i)).toBeGreaterThan(0.8);
  });

  it('suit la pente du circuit au débouché : jamais au-dessus des passages piétons', () => {
    for (const m of mouths) {
      const e = layout.network.edges.get(m.edge)!;
      for (const p of points(crossAsphalt(layout, [m]))) {
        const hit = layout.nearestRoad(p.x, p.z);
        if (hit.dist > 7.4 || layout.edges[hit.edge]!.id !== e.id) continue;
        expect(p.y - layout.y(hit.alt, p.x, p.z), `${m.edge} ${m.s}`).toBeLessThan(0.125);
      }
    }
  });

  it('pose le bord intérieur des trottoirs sur la chaussée, sans jour dessous', () => {
    const m = mouths[0]!;
    const all = points(crossSidewalks(layout, [m]));
    const lift = (p: { x: number; y: number; z: number }) => p.y - surfaceY(layout, p.x, p.z);
    expect(Math.min(...all.map(lift))).toBeCloseTo(0.07, 3);
    expect(Math.max(...all.map(lift))).toBeCloseTo(0.16, 3);
  });

  it('borde ces rues de trottoirs qui ne débordent pas sur le circuit', () => {
    const all = points(crossSidewalks(layout, mouths));
    expect(all.length).toBeGreaterThan(mouths.length * 16);
    for (const p of all) expect(layout.nearestRoad(p.x, p.z).dist).toBeGreaterThan(6.5);
  });

  it('peint les passages piétons en travers des débouchés, et du circuit aux feux', () => {
    const all = points(crosswalks(layout, mouths));
    expect(all.length).toBeGreaterThan(mouths.length * 4 * 4);
    for (const p of all) expect(layout.nearestRoad(p.x, p.z).dist).toBeLessThan(8.5);
    expect(all.some((p) => layout.nearestRoad(p.x, p.z).dist < 2)).toBe(true);
  });

  it('creuse la voie des ruelles au-delà du trottoir', () => {
    const all = points(alleyLanes(layout, [{ edge: 'montreal-pagnuelo', side: 1, s: 338 }]));
    expect(all.length).toBeGreaterThan(8);
    for (const p of all) {
      const d = layout.nearestRoad(p.x, p.z).dist;
      expect(d).toBeGreaterThan(7);
      expect(d).toBeLessThan(26);
    }
  });
});
