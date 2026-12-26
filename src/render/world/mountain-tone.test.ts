import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../core/palette';
import { mountainTone, SNOW_ECO, type Slope } from './mountain-tone';

/** Un versant doux, bas, sans bois, dans le pays inventé ; chaque test n'en change que ce qu'il regarde. */
const slope = (s: Partial<Slope> = {}): THREE.Color => mountainTone({ x: 100, z: 200, eco: 50, ny: 0.95, woods: 0, wild: 0, fall: 0, ...s }, new THREE.Color());
/** Écart entre la composante la plus forte et la plus faible : petit pour un gris ou un blanc. */
const vivid = (c: THREE.Color) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
const light = (c: THREE.Color) => c.r + c.g + c.b;

describe('mountainTone', () => {
  it('peint un pré vert en bas', () => {
    const c = slope();
    expect(c.g).toBeGreaterThan(c.r);
    expect(c.g).toBeGreaterThan(c.b);
  });

  it('assombrit les bois sous la limite des arbres, et pas au-dessus', () => {
    expect(light(slope({ woods: 1 }))).toBeLessThan(0.85 * light(slope()));
    expect(slope({ woods: 1, eco: 360 }).getHex()).toBe(slope({ eco: 360 }).getHex());
  });

  it('dore les bois des régions d’automne', () => {
    const c = slope({ woods: 1, fall: 1 });
    expect(c.r).toBeGreaterThan(c.g);
  });

  it('montre la roche sur les faces raides d’une vraie montagne', () => {
    expect(vivid(slope({ ny: 0.4, wild: 1 }))).toBeLessThan(0.5 * vivid(slope({ wild: 1 })));
  });

  it('montre la roche en altitude, même à plat', () => {
    expect(vivid(slope({ eco: 520 }))).toBeLessThan(0.5 * vivid(slope()));
  });

  it('pose la neige au-dessus de la ligne, sur ce qui est à plat seulement', () => {
    const top = slope({ eco: SNOW_ECO + 80 });
    expect(light(top)).toBeGreaterThan(0.9 * light(PALETTE.snow));
    expect(light(slope({ eco: SNOW_ECO + 80, ny: 0.4, wild: 1 }))).toBeLessThan(0.6 * light(top));
  });
});
