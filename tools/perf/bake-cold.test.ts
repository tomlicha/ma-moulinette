/** Un seul monde, à froid (moteur JS non chauffé), construit ou relu : `$env:COLD='built'|'baked'`, `$env:BAKE_VARIANT='winter-xmas'`. */
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { describe, it } from 'vitest';
import { COL_DES_ERABLES } from '../../src/domain/course/courses/col-des-erables';
import { buildWorldSteps, WORLD_HIGH } from '../../src/render/world/world';
import { WorldLayout } from '../../src/render/world/world-layout';
import { drain } from '../../src/shared/util/background';

const mode = process.env.COLD;
describe.skipIf(!mode)('monde à froid', () => {
  it('chronomètre un seul passage', { timeout: 300_000 }, () => {
    const variant = process.env.BAKE_VARIANT ?? 'winter-xmas';
    const [season, xmas] = variant.split('-');
    const layout = drain(WorldLayout.build(COL_DES_ERABLES));
    const file = (n: string) => {
      const b = readFileSync(new URL(`./baked/montreal-${variant}-${n}.bin`, import.meta.url));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    };
    const baked = mode === 'baked' ? { cityBuildings: file('buildings'), cityStreets: file('streets') } : undefined;
    const t = performance.now();
    drain(buildWorldSteps(layout, new THREE.Scene(), { ...WORLD_HIGH, winter: season === 'winter', christmas: xmas === 'xmas', baked }));
    const line = `${mode} ${variant} : ${(performance.now() - t).toFixed(0)} ms`;
    if (process.env.BAKE_OUT) writeFileSync(process.env.BAKE_OUT, line + '\n');
    console.log(line);
  });
});
