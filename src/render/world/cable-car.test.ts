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
    car.update(0.016, { x: -3000, y: 400, z: -1500, heading: 0, cable: true, progress: 0.5 });
    expect(cabin.position.toArray()).toEqual([-3000, 400, -1500]);
    car.update(0.016);
    expect(cabin.position.distanceTo(top)).toBeLessThan(0.01);
  });

  it('traîne sa queue de comète pendant la descente seulement', () => {
    const car = buildCableCar(layout);
    const cabin = car.group.children[car.group.children.length - 1]!;
    const tail = cabin.getObjectByName('traîne')!;
    expect(tail.visible).toBe(false);
    car.update(0.016, { x: 0, y: 400, z: 0, heading: 0, cable: true, progress: 0.5 });
    expect(tail.visible).toBe(true);
    car.update(0.016);
    expect(tail.visible).toBe(false);
  });
});
