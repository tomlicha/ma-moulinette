import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { createTones, DAY } from '../core/ambiance';
import { WinterMask } from './winter';
import { buildWaterSteps } from './world';
import { WorldLayout } from './world-layout';

describe('buildWaterSteps', () => {
  it('donne à la surface des lacs les normales que le calcul des normales lui trouve', () => {
    const layout = drain(WorldLayout.build(COL_DES_ERABLES));
    const water = drain(buildWaterSteps(layout, createTones(DAY), WinterMask.of(layout, false)));
    let meshes = 0;
    water.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      meshes++;
      const g = (o as THREE.Mesh).geometry;
      const given = g.getAttribute('normal').array as Float32Array;
      expect(given.length).toBeGreaterThan(30_000);
      const computed = g.clone();
      computed.deleteAttribute('normal');
      computed.computeVertexNormals();
      const want = computed.getAttribute('normal').array as Float32Array;
      expect(Buffer.from(given.buffer, given.byteOffset, given.byteLength).equals(Buffer.from(want.buffer, want.byteOffset, want.byteLength))).toBe(true);
    });
    expect(meshes).toBe(1);
  });
});
