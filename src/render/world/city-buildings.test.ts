import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildCityBuildings, windowRowGeometry, WINDOWS_PER_FACE } from './city-buildings';
import { ROAD_HALF, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const clearings: { x: number; z: number; r: number }[] = [];
const group = drain(buildCityBuildings(layout, clearings));
const [walls, bands, slabs, gables] = group.children as THREE.InstancedMesh[];

/** Les quatre coins au pied d'un mur, dans le monde. */
function footprint(mesh: THREE.InstancedMesh, i: number): THREE.Vector3[] {
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(i, m);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => new THREE.Vector3(u! * 0.5, 0, v! * 0.5).applyMatrix4(m));
}

describe('les immeubles de Montréal', () => {
  it('se dessinent en quatre maillages instanciés : murs, bandes de fenêtres, dalles de toit, pignons', () => {
    expect(group.children).toHaveLength(4);
    for (const m of group.children) expect(m).toBeInstanceOf(THREE.InstancedMesh);
    expect(walls!.count).toBeGreaterThan(600);
  });

  it('réservent l’emprise de chacun au décor', () => {
    expect(clearings).toHaveLength(walls!.count);
  });

  it('ont au moins une bande de fenêtres et un toit chacun, plat (dalle) ou à deux pans (maison)', () => {
    expect(bands!.count).toBeGreaterThanOrEqual(walls!.count);
    expect(slabs!.count + gables!.count).toBe(walls!.count);
    expect(slabs!.count).toBeGreaterThan(0);
    expect(gables!.count).toBeGreaterThan(0);
  });

  it('n’ont aucun coin à moins de ROAD_HALF + 2 d’une route, liaison comprise', () => {
    for (let i = 0; i < walls!.count; i++) {
      for (const c of footprint(walls!, i)) expect(layout.nearestRoad(c.x, c.z).dist, `immeuble ${i} en ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`).toBeGreaterThan(ROAD_HALF + 2);
    }
  });

  it('ne bâtit rien sur une emprise déjà prise', () => {
    const first = footprint(walls!, 0);
    const cx = first.reduce((s, p) => s + p.x, 0) / 4;
    const cz = first.reduce((s, p) => s + p.z, 0) / 4;
    const taken = [{ x: cx, z: cz, r: 80 }];
    const again = drain(buildCityBuildings(layout, taken));
    expect((again.children[0] as THREE.InstancedMesh).count).toBeLessThan(walls!.count);
  });

  it('ne bâtit rien sans le circuit de Montréal', () => {
    const none = drain(buildCityBuildings({ network: { edges: new Map() } } as unknown as WorldLayout, []));
    expect(none.children).toHaveLength(0);
  });
});

describe('la rangée de fenêtres d’un étage', () => {
  const g = windowRowGeometry();
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');

  it('a des fenêtres séparées sur les quatre faces : deux triangles par fenêtre', () => {
    expect(p.count).toBe(4 * WINDOWS_PER_FACE * 6);
  });

  it('les pose sur les faces du cube unité, tournées vers l’extérieur', () => {
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeCloseTo(0.5);
      expect(y === 0 || y === 1).toBe(true);
      expect(n.getX(i) * x + n.getZ(i) * z).toBeGreaterThan(0.4);
    }
  });

  it('laisse du mur entre deux fenêtres voisines', () => {
    // Sur la face avant (z = 0,5), les bords des fenêtres ne se touchent jamais.
    const xs: number[] = [];
    for (let i = 0; i < p.count; i += 1) if (n.getZ(i) > 0.9) xs.push(Math.round(p.getX(i) * 1000) / 1000);
    const edges = [...new Set(xs)].sort((a, b) => a - b);
    expect(edges).toHaveLength(2 * WINDOWS_PER_FACE);
    for (let k = 1; k + 1 < edges.length; k += 2) expect(edges[k + 1]! - edges[k]!).toBeGreaterThan(0.02);
  });
});
