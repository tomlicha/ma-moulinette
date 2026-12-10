import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { BIKE_NODE } from '../core/asset-contract';
import type { Kit } from '../core/region-material';
import { GarageOutside, WARM_WHITE, type OutsideRider } from './garage-outside';

function fake() {
  const made: (OutsideRider & { kits: Kit[]; posed: unknown[] })[] = [];
  const outside = new GarageOutside(() => {
    const group = new THREE.Group();
    const rear = new THREE.Object3D();
    rear.name = BIKE_NODE.rearWheel;
    const body = new THREE.Mesh();
    body.castShadow = body.receiveShadow = true;
    group.add(rear, body);
    const rider = { group, kits: [] as Kit[], posed: [] as unknown[], material: { paint: (k: Kit) => rider.kits.push(k) }, animate: (...args: unknown[]) => void (rider.posed = args) };
    made.push(rider);
    return rider;
  });
  return { outside, made };
}
const shown = (made: { group: THREE.Group }[]) => made.map((r) => r.group.visible);

describe('le dehors du garage', () => {
  it('prépare un cycliste par place, une fois pour toutes, caché tant qu’aucun ami ne l’occupe', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    expect(shown(made)).toEqual([false, false, false]);
    outside.setFriends([{ slot: 4, riding: true }]);
    outside.setFriends([{ slot: 2, riding: false }, { slot: 4, riding: true }]);
    outside.setFriends([]);
    expect(made).toHaveLength(3);
  });

  it('montre les amis demandés avant l’arrivée de leur modèle', () => {
    const { outside, made } = fake();
    outside.group.visible = true;
    outside.setFriends([{ slot: 1, riding: true }, { slot: 2, riding: false }]);
    outside.setRiders({} as never);
    expect(shown(made)).toEqual([true, true, false]);
    expect(made[0]!.kits).toHaveLength(1);
  });

  it('un ami qui roule est en selle, un ami en ligne a le pied à terre, et aucun ne pédale', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    outside.setFriends([{ slot: 1, riding: true }, { slot: 2, riding: false }]);
    expect(made[0]!.posed).toEqual([0, 0, 0, false, 0]);
    expect(made[1]!.posed).toEqual([0, 0, 0, false, 1]);
  });

  it('les amis ont leur vélo entier, sans home trainer', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    expect(made.every((r) => r.group.getObjectByName(BIKE_NODE.rearWheel)!.visible)).toBe(true);
    expect(made.every((r) => r.group.position.y === 0)).toBe(true);
  });

  it('ne repeint un cycliste que si l’ami de sa place change', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    outside.setFriends([{ slot: 1, riding: true }]);
    outside.setFriends([{ slot: 1, riding: false }]);
    expect(made[0]!.kits).toHaveLength(1);
    outside.setFriends([{ slot: 5, riding: false }]);
    expect(made[0]!.kits).toHaveLength(2);
  });

  it('ne projette aucune ombre : elle tomberait dehors, où rien ne la reçoit', () => {
    const { outside } = fake();
    outside.setRiders({} as never);
    outside.group.traverse((o) => expect(o.castShadow).toBe(false));
  });

  it('surexpose le ciel vers le blanc chaud du calque, sans toucher aux amis, et le rend au jour', () => {
    const { outside, made } = fake();
    outside.setRiders({} as never);
    outside.setFriends([{ slot: 1, riding: true }]);
    const day = outside.sky.material.color.getHex();
    outside.setGlow(0.5);
    const half = outside.sky.material.color;
    expect(half.getHex()).not.toBe(day);
    expect(half.getHex()).not.toBe(WARM_WHITE.getHex());
    outside.setGlow(1);
    expect(outside.sky.material.color.getHex()).toBe(WARM_WHITE.getHex());
    expect(shown(made)).toEqual([true, false, false]);
    expect(made[0]!.kits).toHaveLength(1);
    outside.setGlow(0);
    expect(outside.sky.material.color.getHex()).toBe(day);
  });
});
