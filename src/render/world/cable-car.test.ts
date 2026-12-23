import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { buildCableCar, cableFloor, pylonSpots } from './cable-car';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const cable = COL_DES_ERABLES.edges.get('alpe-telepherique')!;

describe('téléphérique', () => {
  it('plante ses pylônes entre les deux gares, dans l’ordre', () => {
    const spots = pylonSpots(cable);
    expect(spots.length).toBeGreaterThan(5);
    for (let i = 1; i < spots.length; i++) expect(spots[i]).toBeGreaterThan(spots[i - 1]!);
    for (const s of spots) {
      const p = cable.pointAt(s);
      expect(Math.hypot(p.x - cable.from.x, p.z - cable.from.z)).toBeGreaterThan(150);
      expect(Math.hypot(p.x - cable.to.x, p.z - cable.to.z)).toBeGreaterThan(150);
    }
  });

  it('la cabine attend à la station, suit le cycliste, puis y retourne', () => {
    const car = buildCableCar(layout);
    const cabin = car.group.children[car.group.children.length - 1]!;
    const top = cableFloor(layout, cable, 0);
    expect(cabin.position.distanceTo(top)).toBeLessThan(0.01);
    car.update(0.016, { x: -3000, y: 400, z: -1500, heading: 0, line: 0, cable: true, progress: 0.5 });
    expect(cabin.position.toArray()).toEqual([-3000, 400, -1500]);
    car.update(0.016);
    expect(cabin.position.distanceTo(top)).toBeLessThan(0.01);
  });

  it('ne pose rien au village, d’où partent des parcours : ni plateforme ni arche sur la route ou devant le garage', () => {
    expect(COL_DES_ERABLES.nodes.get('village')).toBe(cable.to);
    const car = buildCableCar(layout);
    car.group.updateMatrixWorld(true);
    const road = layout.y(cable.to.altitude, cable.to.x, cable.to.z);
    const v = new THREE.Vector3();
    let low = 0;
    car.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const at = mesh.isMesh ? mesh.geometry.getAttribute('position') : undefined;
      // Les perles du câble sont des copies d'un seul gabarit : on regarde chaque copie, pas le gabarit.
      const copies = (o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1;
      const place = new THREE.Matrix4();
      for (let c = 0; c < copies; c++) {
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).getMatrixAt(c, place);
        for (let i = 0; at && i < at.count; i++) {
          v.fromBufferAttribute(at, i).applyMatrix4(place).applyMatrix4(mesh.matrixWorld);
          // Le câble passe à 4 m : tout ce qui est plus bas, à moins de 8 m du départ, gênerait la route.
          if (Math.hypot(v.x - cable.to.x, v.z - cable.to.z) < 8 && v.y < road + 2) low++;
        }
      }
    });
    expect(low).toBe(0);
  });

  it('de loin, ni la cabine ni la gare du haut ne sont dessinées : rien à préparer pour elles avant la première image', () => {
    const car = buildCableCar(layout);
    const cabin = car.group.children[car.group.children.length - 1]!;
    const gare = car.group.getObjectByName('gare du haut')!;
    car.update(0, undefined, { x: 0, z: 0 });
    expect([cabin.visible, gare.visible]).toEqual([false, false]);
    car.update(0, undefined, { x: cable.from.x + 100, z: cable.from.z });
    expect([cabin.visible, gare.visible]).toEqual([true, true]);
  });

  it('traîne sa queue de comète pendant la descente seulement', () => {
    const car = buildCableCar(layout);
    const cabin = car.group.children[car.group.children.length - 1]!;
    const tail = cabin.getObjectByName('traîne')!;
    expect(tail.visible).toBe(false);
    car.update(0.016, { x: 0, y: 400, z: 0, heading: 0, line: 0, cable: true, progress: 0.5 });
    expect(tail.visible).toBe(true);
    car.update(0.016);
    expect(tail.visible).toBe(false);
  });
});
