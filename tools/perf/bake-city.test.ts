/**
 * Prototype du précalcul : Montréal (immeubles et objets des rues) écrit puis relu. Inactif par défaut ; depuis PowerShell :
 *
 *   $env:BAKE='winter xmas'; npx vitest run tools/perf/bake-city.test.ts      (ou BAKE='plain')
 *
 * 1. construit le monde en capturant les maillages, écrit `tools/perf/baked/montreal-<variante>-{buildings,streets}.bin` ;
 * 2. reconstruit le monde en relisant ces fichiers ; compare chaque matrice et chaque couleur, bit à bit ;
 * 3. chronomètre les deux, monde entier et morceau par morceau. Les durées sont celles de cet ordinateur (Node).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../src/domain/course/courses/col-des-erables';
import type { BakedWorld } from '../../src/render/world/baked-city';
import { buildWorldSteps, WORLD_HIGH } from '../../src/render/world/world';
import { WorldLayout } from '../../src/render/world/world-layout';
import { drain } from '../../src/shared/util/background';

const flags = (process.env.BAKE ?? '').split(/\s+/).filter(Boolean);

function lots(root: THREE.Object3D, prefix: string): THREE.InstancedMesh[] {
  const found: THREE.InstancedMesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh && o.name.startsWith(prefix)) found.push(o as THREE.InstancedMesh);
  });
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

describe.skipIf(!flags.length)('Montréal précalculé', () => {
  it('relit exactement ce qui se calcule, plus vite', { timeout: 600_000 }, () => {
    const opts = { ...WORLD_HIGH, winter: flags.includes('winter'), christmas: flags.includes('xmas') };
    const layout = drain(WorldLayout.build(COL_DES_ERABLES));
    const variant = `${opts.winter ? 'winter' : 'plain'}-${opts.christmas ? 'xmas' : 'plain'}`;

    const capture: BakedWorld = {};
    let t = performance.now();
    const built = drain(buildWorldSteps(layout, new THREE.Scene(), { ...opts, capture }));
    const coldMs = performance.now() - t;
    // Un second passage à chaud, comme les relectures : la comparaison ne doit pas payer seule le démarrage du moteur JS.
    t = performance.now();
    drain(buildWorldSteps(layout, new THREE.Scene(), opts));
    const buildMs = performance.now() - t;
    expect(capture.cityBuildings && capture.cityStreets).toBeTruthy();

    mkdirSync(new URL('./baked/', import.meta.url), { recursive: true });
    const sizes: string[] = [];
    for (const [name, buf] of [['buildings', capture.cityBuildings!], ['streets', capture.cityStreets!]] as const) {
      writeFileSync(new URL(`./baked/montreal-${variant}-${name}.bin`, import.meta.url), new Uint8Array(buf));
      sizes.push(`${name} ${(buf.byteLength / 1024).toFixed(0)} Kio (brotli ${(brotliCompressSync(new Uint8Array(buf)).byteLength / 1024).toFixed(0)} Kio)`);
    }

    const runs: number[] = [];
    let baked!: ReturnType<typeof buildWorldSteps> extends Generator<void, infer W> ? W : never;
    for (let i = 0; i < 3; i++) {
      t = performance.now();
      baked = drain(buildWorldSteps(layout, new THREE.Scene(), { ...opts, baked: { cityBuildings: capture.cityBuildings, cityStreets: capture.cityStreets } }));
      runs.push(performance.now() - t);
    }

    // Même contenu, bit à bit.
    let compared = 0;
    for (const prefix of ['city-', 'street-']) {
      const a = lots(built.group, prefix);
      const b = lots(baked.group, prefix);
      expect(b.map((m) => `${m.name}:${m.count}`)).toEqual(a.map((m) => `${m.name}:${m.count}`));
      for (const [i, m] of a.entries()) {
        expect(Buffer.from(b[i]!.instanceMatrix.array.buffer, 0, m.count * 64).equals(Buffer.from(m.instanceMatrix.array.buffer, 0, m.count * 64)), `${m.name} matrices`).toBe(true);
        expect(Buffer.from(b[i]!.instanceColor!.array.buffer, 0, m.count * 12).equals(Buffer.from(m.instanceColor!.array.buffer, 0, m.count * 12)), `${m.name} couleurs`).toBe(true);
        compared += m.count;
      }
    }
    const lines = [
      `variante ${variant} : ${compared} instances identiques bit à bit`,
      `monde construit : ${coldMs.toFixed(0)} ms à froid, ${buildMs.toFixed(0)} ms à chaud ; relu (3 passages) : ${runs.map((r) => r.toFixed(0)).join(' · ')} ms ; gain ${(buildMs - Math.min(...runs)).toFixed(0)} ms`,
      sizes.join(' ; '),
    ];
    if (process.env.BAKE_OUT) writeFileSync(process.env.BAKE_OUT, lines.join('\n') + '\n');
    console.log(lines.join('\n'));
  });
});
