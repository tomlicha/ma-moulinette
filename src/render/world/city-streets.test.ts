import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildCityBuildings } from './city-buildings';
import { buildCityStreets, cityStreetStretches, inStreet } from './city-streets';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const footprints = drain(buildCityBuildings(layout, [])).userData.footprints as CityBuilding[];
const group = drain(buildCityStreets(layout, footprints));
const meshes = group.children as THREE.InstancedMesh[];

/** Les quatre coins au sol de chaque instance, et son centre. */
function placed(mesh: THREE.InstancedMesh) {
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox!;
  const m = new THREE.Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    const corners = [[min.x, min.z], [max.x, min.z], [max.x, max.z], [min.x, max.z]].map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(m));
    return { corners, centre: new THREE.Vector3().setFromMatrixPosition(m) };
  });
}

describe('les rues de Montréal', () => {
  it('ne concernent que les tronçons de ville de Montréal, loin des carrefours', () => {
    const stretches = cityStreetStretches(layout);
    expect(stretches.length).toBeGreaterThan(3);
    for (const t of stretches) {
      expect(t.edge).toMatch(/^montreal-/);
      expect(t.edge).not.toBe('montreal-camillien');
      expect(t.from).toBeGreaterThanOrEqual(22);
      expect(t.to).toBeLessThanOrEqual(layout.network.edges.get(t.edge)!.lengthM - 22);
    }
  });

  it('se garnissent d’un maillage instancié par sorte, dessiné de près', () => {
    expect(meshes.length).toBeLessThanOrEqual(10);
    for (const m of meshes) {
      expect(m.name).toMatch(/^street-/);
      expect(m.userData.nearby).toBe(true);
    }
    const cars = meshes.filter((m) => /sedan|hatch|suv/.test(m.name)).reduce((n, m) => n + m.count, 0);
    expect(cars).toBeGreaterThan(300);
  });

  it('laissent la place à ce qui est déjà planté là, même au bout d’une voiture', () => {
    const sedans = (g: THREE.Group) => g.children.find((m) => m.name === 'street-sedan') as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    sedans(group).getMatrixAt(5, m);
    const centre = new THREE.Vector3().setFromMatrixPosition(m);
    // Un poteau planté à 2 m du milieu, dans la longueur de la voiture.
    const pole = new THREE.Vector3(0, 0, 2).applyMatrix4(m);
    const after = sedans(drain(buildCityStreets(layout, footprints, undefined, [{ x: pole.x, z: pole.z, r: 0.2 }])));
    expect(after.count).toBe(sedans(group).count - 1);
    for (const { centre: c } of placed(after)) expect(Math.hypot(c.x - centre.x, c.z - centre.z)).toBeGreaterThan(1);
  });

  it('ne posent rien sur une chaussée, ni dans un immeuble', () => {
    for (const mesh of meshes) {
      for (const { corners, centre } of placed(mesh)) {
        for (const c of corners) expect(layout.nearestRoad(c.x, c.z).dist, `${mesh.name} en ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`).toBeGreaterThan(3.5);
        const inside = footprints.some((b) => {
          const dx = centre.x - b.x;
          const dz = centre.z - b.z;
          return Math.abs(dx * Math.cos(b.angle) + dz * Math.sin(b.angle)) < b.w / 2 && Math.abs(-dx * Math.sin(b.angle) + dz * Math.cos(b.angle)) < b.d / 2;
        });
        expect(inside, `${mesh.name} dans un immeuble en ${centre.x.toFixed(0)}, ${centre.z.toFixed(0)}`).toBe(false);
      }
    }
  });
});

describe('savoir si un bout de route est une rue', () => {
  const stretches = [{ edge: 'a', from: 100, to: 200 }];

  it('seulement sur sa route, et entièrement dans un tronçon', () => {
    expect(inStreet(stretches, 'a', 100, 104)).toBe(true);
    expect(inStreet(stretches, 'a', 150)).toBe(true);
    expect(inStreet(stretches, 'a', 98, 102)).toBe(false);
    expect(inStreet(stretches, 'a', 201)).toBe(false);
    expect(inStreet(stretches, 'b', 150)).toBe(false);
  });
});
