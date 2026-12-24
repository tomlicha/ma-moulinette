import { describe, expect, it } from 'vitest';
import { PARKING_OUT_M, SIDEWALK_OUT_M, type Street, type StreetPart } from './street-layout';
import { winterItems } from './winter-street';

/** Une route droite vers +x : le côté gauche est en -z. */
const street: Street = { from: 100, to: 2100, pointAt: (s) => ({ x: s, z: 0 }), headingAt: () => 0, heightAt: () => 0 };
const items = winterItems(street, () => true);
const of = (part: StreetPart) => items.filter((i) => i.part === part);

describe('la rue en hiver', () => {
  it('borde les deux trottoirs de bancs de neige, à cheval sur la bordure', () => {
    for (const side of [-1, 1]) expect(of('snowbank').filter((i) => Math.sign(i.z) === side).length).toBeGreaterThan(250);
    for (const i of of('snowbank')) {
      expect(Math.abs(i.z)).toBeGreaterThan(PARKING_OUT_M);
      expect(Math.abs(i.z)).toBeLessThan(SIDEWALK_OUT_M - 1);
    }
  });

  it('fait passer quelques déneigeuses sur la bande, et de plus rares chenillettes sur le trottoir', () => {
    expect(of('plow').length).toBeGreaterThanOrEqual(6);
    expect(of('plow').length).toBeLessThanOrEqual(16);
    expect(of('chenillette').length).toBeGreaterThanOrEqual(4);
    expect(of('chenillette').length).toBeLessThanOrEqual(of('plow').length);
    for (const i of of('plow')) expect(Math.abs(i.z)).toBeLessThan(PARKING_OUT_M);
    for (const i of of('chenillette')) expect(Math.abs(i.z)).toBeGreaterThan(PARKING_OUT_M);
  });

  it('ne pose un banc que s’il est libre d’un bout à l’autre', () => {
    const open = winterItems(street, (x) => Math.abs(x - 1000) > 2);
    for (const i of open.filter((p) => p.part === 'snowbank')) expect(Math.abs(i.x - 1000)).toBeGreaterThan(4);
  });

  it('ne demande à un engin que sa largeur : il passe au ras des façades', () => {
    const tight = winterItems(street, (_x, _z, r) => r <= 1.2);
    expect(tight.filter((i) => i.part === 'plow')).toHaveLength(of('plow').length);
    expect(tight.filter((i) => i.part === 'chenillette')).toHaveLength(of('chenillette').length);
  });

  it('ne pose rien hors de la neige', () => {
    expect(winterItems(street, () => true, () => 0)).toEqual([]);
  });

  it('donne toujours la même rue', () => {
    expect(winterItems(street, () => true)).toEqual(items);
  });
});
