import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { BIKE_NODE } from '../core/asset-contract';
import { DetachedBike } from './garage-bike';

function model(): THREE.Group {
  const g = new THREE.Group();
  const front = new THREE.Object3D();
  front.name = BIKE_NODE.frontWheel;
  front.position.y = 0.34;
  const rear = new THREE.Object3D();
  rear.name = BIKE_NODE.rearWheel;
  const crank = new THREE.Object3D();
  crank.name = BIKE_NODE.crankset;
  for (const name of [BIKE_NODE.pedalL, BIKE_NODE.pedalR]) {
    const p = new THREE.Object3D();
    p.name = name;
    crank.add(p);
  }
  g.add(front, rear, crank, new THREE.Mesh());
  return g;
}

const hand = { on: 'hand', x: 1.5, z: -1.2, yaw: Math.PI } as const;

describe('le vélo détaché du trainer', () => {
  it('attend caché, roue arrière visible, et ne touche pas au modèle d’origine', () => {
    const m = model();
    m.getObjectByName(BIKE_NODE.rearWheel)!.visible = true;
    const bike = new DetachedBike(m, new THREE.MeshBasicMaterial(), { x: 0.9, z: -0.7, yaw: Math.PI / 2 });
    expect(bike.group.visible).toBe(false);
    expect(bike.group.getObjectByName(BIKE_NODE.rearWheel)!.visible).toBe(true);
    bike.show({ on: 'trainer' }, 0.1, 0, 0);
    expect(bike.group.visible).toBe(false);
    expect(bike.easing).toBe(false);
  });

  it('se pose au sol à sa place, au cap demandé', () => {
    const bike = new DetachedBike(model(), new THREE.MeshBasicMaterial(), { x: 1.5, z: -1.2, yaw: Math.PI });
    bike.show(hand, 0.1, 0, 0);
    expect(bike.group.visible).toBe(true);
    expect(bike.group.position.toArray()).toEqual([1.5, 0, -1.2]);
    expect(bike.group.rotation.y).toBeCloseTo(Math.PI);
  });

  it('en quittant le trainer, il glisse vers sa place au lieu d’y sauter', () => {
    const bike = new DetachedBike(model(), new THREE.MeshBasicMaterial(), { x: 0.9, z: -0.7, yaw: Math.PI / 2 });
    bike.show(hand, 0, 0, 0);
    expect(bike.group.position.x).toBeCloseTo(0.9); // il part d'où il était
    expect(bike.easing).toBe(true);
    for (let k = 0; k < 120; k++) bike.show(hand, 1 / 60, 0, 0);
    expect(bike.group.position.x).toBeCloseTo(1.5);
    expect(bike.group.position.z).toBeCloseTo(-1.2);
    expect(bike.group.rotation.y).toBeCloseTo(Math.PI);
    expect(bike.easing).toBe(false);
  });

  it('ses roues tournent avec sa vitesse, son pédalier avec l’angle donné', () => {
    const bike = new DetachedBike(model(), new THREE.MeshBasicMaterial(), { x: 1.5, z: -1.2, yaw: Math.PI });
    bike.show(hand, 0.5, 0, 1);
    const wheel = bike.group.getObjectByName(BIKE_NODE.rearWheel)!;
    expect(wheel.rotation.x).toBe(0);
    bike.show(hand, 0.5, 1.8, 1);
    expect(wheel.rotation.x).toBeCloseTo((1.8 / 0.34) * 0.5);
    expect(bike.group.getObjectByName(BIKE_NODE.crankset)!.rotation.x).toBeCloseTo(1);
  });

  it('revient sur le trainer : il se cache, et repart de là la fois d’après', () => {
    const bike = new DetachedBike(model(), new THREE.MeshBasicMaterial(), { x: 0.9, z: -0.7, yaw: Math.PI / 2 });
    bike.show(hand, 0, 0, 0);
    bike.show({ on: 'trainer' }, 0.1, 0, 0);
    expect(bike.group.visible).toBe(false);
    bike.show(hand, 0, 0, 0);
    expect(bike.group.position.x).toBeCloseTo(0.9);
  });
});
