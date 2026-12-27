import { describe, expect, it } from 'vitest';
import { bakeNoiseBytes, CUBE_SIZE, NOISE_SIZE } from '../core/noise-bytes';
import { bakeTextureBytes } from './texture-bake';
import { GROUND_SIZE, ROAD_SIZE } from './ground-paint';
import { ROAD_HALF } from './world-layout';

describe('bakeTextureBytes', () => {
  const request = { scale: 1, roadWidthM: 2 * ROAD_HALF } as const;
  const full = bakeTextureBytes(request);

  it('rend les quatre textures à leur taille', () => {
    expect(full.noise.length).toBe(NOISE_SIZE * NOISE_SIZE * 4);
    expect(full.cube.length).toBe(CUBE_SIZE ** 3);
    expect(full.road.length).toBe(ROAD_SIZE.w * ROAD_SIZE.h * 4);
    expect(full.ground.length).toBe(GROUND_SIZE * GROUND_SIZE * 4);
  });

  it('sur un écran tactile, l’usure est deux fois plus petite dans chaque sens, le bruit inchangé', () => {
    const half = bakeTextureBytes({ ...request, scale: 0.5 });
    expect(half.road.length).toBe(full.road.length / 4);
    expect(half.ground.length).toBe(full.ground.length / 4);
    expect(Buffer.from(half.noise).equals(Buffer.from(full.noise))).toBe(true);
  });

  it('est le même d’un appel à l’autre, et le bruit celui de `bakeNoiseBytes`', () => {
    const again = bakeTextureBytes(request);
    for (const k of ['noise', 'cube', 'road', 'ground'] as const) expect(Buffer.from(again[k]).equals(Buffer.from(full[k])), k).toBe(true);
    const direct = bakeNoiseBytes();
    expect(Buffer.from(direct.noise).equals(Buffer.from(full.noise))).toBe(true);
    expect(Buffer.from(direct.cube).equals(Buffer.from(full.cube))).toBe(true);
  });
});
