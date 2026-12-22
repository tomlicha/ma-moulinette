/**
 * Les étapes de la construction du monde, chronométrées une à une (sans GPU) : la durée de chaque tranche entre deux
 * `yield`, ce qui fige la page quand l'appareil la déroule. Les gels sont les tranches les plus longues. Inactif par
 * défaut (il ne vérifie rien) ; à lancer depuis PowerShell :
 *
 *   $env:WORLD_STEPS='25 christmas winter'; npx vitest run tools/perf/world-steps.test.ts
 *
 * Premier mot : le seuil en ms ; ensuite `christmas`, `winter`, `low` (profil des écrans tactiles). Les durées sont
 * celles de cet ordinateur : un téléphone est 4 à 5 fois plus lent. Les étiquettes viennent de `globalThis.__cur`,
 * posées à titre provisoire dans `buildWorldSteps` quand on cherche un coupable.
 */
import { writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { COL_DES_ERABLES } from '../../src/domain/course/courses/col-des-erables';
import { buildWorldSteps, WORLD_HIGH, WORLD_LOW } from '../../src/render/world/world';
import { WorldLayout } from '../../src/render/world/world-layout';
import { drain } from '../../src/shared/util/background';

const [threshold = '25', ...flags] = (process.env.WORLD_STEPS ?? '').split(/\s+/).filter(Boolean);
const RIDE = process.env.WORLD_RIDE;

describe.skipIf(!process.env.WORLD_STEPS)('étapes du monde', () => {
  it('chronomètre chaque tranche', { timeout: 300_000 }, () => {
    const opts = { ...(flags.includes('low') ? WORLD_LOW : WORLD_HIGH), christmas: flags.includes('christmas'), winter: flags.includes('winter') };
    // Le plan lui-même (`WorldLayout.build`), tranche par tranche, avant le monde.
    const buildSlices: number[] = [];
    const building = WorldLayout.build(COL_DES_ERABLES);
    let built: IteratorResult<void, WorldLayout>;
    for (;;) {
      const t = performance.now();
      built = building.next();
      buildSlices.push(performance.now() - t);
      if (built.done) break;
    }
    const layout = built.value;
    const steps = buildWorldSteps(layout, new THREE.Scene(), opts);
    const slices: { at: number; ms: number; label: string }[] = [];
    const start = performance.now();
    for (;;) {
      const t0 = performance.now();
      const r = steps.next();
      slices.push({ at: t0 - start, ms: performance.now() - t0, label: String((globalThis as { __cur?: string }).__cur ?? '?') });
      if (r.done) break;
    }
    const total = performance.now() - start;
    const long = slices.filter((s) => s.ms >= Number(threshold)).sort((a, b) => b.ms - a.ms);
    const lines = [
      `monde construit en ${total.toFixed(0)} ms, ${slices.length} tranches, plus longue ${Math.max(...slices.map((s) => s.ms)).toFixed(0)} ms`,
      `plan (WorldLayout.build) : ${buildSlices.length} tranches, plus longue ${Math.max(...buildSlices).toFixed(0)} ms, ${buildSlices.filter((m) => m >= Number(threshold)).length} de ${threshold} ms ou plus`,
      `tranches de ${threshold} ms ou plus : ${long.length}, cumul ${long.reduce((a, s) => a + s.ms, 0).toFixed(0)} ms`,
      ...long.slice(0, 30).map((s) => `  ${s.ms.toFixed(0).padStart(5)} ms  à ${(s.at / 1000).toFixed(1).padStart(5)} s  ${s.label}`),
    ];
    // Vitest garde la sortie standard des tests : le résultat est aussi écrit dans `WORLD_STEPS_OUT` si l'on veut le lire tel quel.
    const tt = ((globalThis as { __tt?: [string, number][] }).__tt ?? []);
    if (tt.length) lines.push('constructeur : ' + tt.slice(1).map(([k, v], i) => `${k} ${(v - tt[i]![1]).toFixed(0)}`).join(' · '));
    if (process.env.WORLD_STEPS_OUT) writeFileSync(process.env.WORLD_STEPS_OUT, lines.join('\n') + '\n');
    console.log(lines.join('\n'));
  });
});

/**
 * Le monde mis à jour en roulant (terrain et décor qui se fabriquent devant le cycliste), chronométré : `world.update`
 * à 30 images par seconde le long de la plus longue route au sol, après le préchauffage des abords du départ.
 *
 *   $env:WORLD_RIDE='3000'; npx vitest run tools/perf/world-steps.test.ts
 *
 * La valeur est la distance roulée, en m. Le résultat est aussi écrit dans `WORLD_STEPS_OUT`.
 */
describe.skipIf(!RIDE)('monde en roulant', () => {
  it('chronomètre world.update', { timeout: 300_000 }, () => {
    const layout = drain(WorldLayout.build(COL_DES_ERABLES));
    const world = drain(buildWorldSteps(layout, new THREE.Scene(), { ...WORLD_LOW, christmas: flags.includes('christmas'), winter: flags.includes('winter') }));
    const edge = [...layout.edges].filter((e) => e.def.surface !== 'track').sort((a, b) => b.lengthM - a.lengthM)[0]!;
    const start = edge.pointAt(0);
    drain(world.primeSteps(start.x, start.z));
    const metres = Math.min(Number(RIDE), edge.lengthM - 1);
    const dt = 1 / 30;
    const speed = 30 / 3.6; // 30 km/h
    const times: number[] = [];
    for (let d = 0; d < metres; d += speed * dt) {
      const p = edge.pointAt(d);
      const t0 = performance.now();
      world.update(dt, { x: p.x, z: p.z });
      times.push(performance.now() - t0);
    }
    const sorted = [...times].sort((a, b) => a - b);
    const sum = times.reduce((a, b) => a + b, 0);
    const lines = [
      `${edge.id} : ${metres.toFixed(0)} m, ${times.length} mises à jour`,
      `cumul ${sum.toFixed(0)} ms · moyenne ${(sum / times.length).toFixed(2)} ms · médiane ${sorted[Math.floor(sorted.length / 2)]!.toFixed(2)} ms · p95 ${sorted[Math.floor(sorted.length * 0.95)]!.toFixed(2)} ms · p99 ${sorted[Math.floor(sorted.length * 0.99)]!.toFixed(2)} ms · pire ${sorted.at(-1)!.toFixed(1)} ms`,
    ];
    if (process.env.WORLD_STEPS_OUT) writeFileSync(process.env.WORLD_STEPS_OUT, lines.join('\n') + '\n');
    console.log(lines.join('\n'));
  });
});
