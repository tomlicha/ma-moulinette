import type * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { WORLDS } from '../../domain/course/courses/worlds';
import { Journey } from '../../domain/sim/journey';
import { drain } from '../../shared/util/background';
import { bakeStartTerrain, inflateStartTerrain } from './baked-start-terrain';
import { Terrain } from './terrain';
import { WinterMask } from './winter';
import { NEAR_TERRAIN_M } from './world';
import { WorldLayout } from './world-layout';

const chunksOf = (t: Terrain) => (t as unknown as { chunks: Map<number, { mesh: THREE.Mesh; fine: boolean }> }).chunks;

describe('le sol des abords du départ précalculé', () => {
  const journey = new Journey(WORLDS, 'tremblant');
  const start = journey.pointAt(0);
  const layout = drain(WorldLayout.build(journey.world));

  it('rend, morceau pour morceau, exactement les mêmes sommets que le calcul (en hiver comme en été)', { timeout: 120_000 }, () => {
    const recorder = drain(Terrain.build(layout, 800));
    const samples = recorder.recordSamples();
    drain(recorder.primeSteps(start.x, start.z, NEAR_TERRAIN_M));
    expect(samples.size).toBeGreaterThan(10);
    const relu = inflateStartTerrain(bakeStartTerrain(samples));
    expect([...relu.keys()].sort()).toEqual([...samples.keys()].sort());

    for (const winter of [false, true]) {
      const mask = WinterMask.of(layout, winter);
      const computed = drain(Terrain.build(layout, 800, mask));
      drain(computed.primeSteps(start.x, start.z, NEAR_TERRAIN_M));
      const fromFile = drain(Terrain.build(layout, 800, mask));
      fromFile.useSamples(relu);
      drain(fromFile.primeSteps(start.x, start.z, NEAR_TERRAIN_M));
      // Chaque morceau a repris son échantillon : rien n'a été recalculé.
      expect((fromFile as unknown as { samples: Map<number, unknown> }).samples.size).toBe(0);
      const a = chunksOf(computed);
      const b = chunksOf(fromFile);
      expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
      for (const [key, chunk] of a) {
        const other = b.get(key)!;
        expect(other.fine).toBe(chunk.fine);
        const names = Object.keys(chunk.mesh.geometry.attributes);
        expect(Object.keys(other.mesh.geometry.attributes).sort()).toEqual(names.sort());
        for (const name of names) {
          const x = chunk.mesh.geometry.getAttribute(name).array as Float32Array;
          const y = other.mesh.geometry.getAttribute(name).array as Float32Array;
          expect(Buffer.from(y.buffer, y.byteOffset, y.byteLength).equals(Buffer.from(x.buffer, x.byteOffset, x.byteLength)), `${winter ? 'hiver' : 'été'} ${key} ${name}`).toBe(true);
        }
      }
    }
  });
});
