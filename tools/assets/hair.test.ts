import { NodeIO, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { FIGURE } from './figure.ts';
import { hairPoints, hairstyle } from './hair.ts';
import { hairCover, HEAD_SCALE, headFrame, ponytailLine } from './head.ts';
import { MeshBuilder } from './mesh.ts';
import type { V3 } from './sdf.ts';

const F = headFrame(solveBindPose());
/** Milieu du crâne, en monde. */
const centre = F.origin.clone().addScaledVector(F.axis, 0.025 * HEAD_SCALE);
const built = new Map<string, MeshBuilder>();
function style(name: 'm' | 'f', tail: boolean): MeshBuilder {
  const key = `${name}${tail}`;
  let b = built.get(key);
  if (!b) {
    const f = FIGURE[name].face;
    b = new MeshBuilder();
    const world = new Vector3(0, -1, 0);
    const down: V3 = [world.dot(F.left), world.dot(F.axis), world.dot(F.face)];
    hairstyle(b, F, f, hairCover, tail ? ponytailLine(f, down) : []);
    built.set(key, b);
  }
  return b;
}

/** Part de l'aire des faces pour laquelle `keep(milieu, normale de la face, ses sommets)` est vrai. */
function share(b: MeshBuilder, keep: (mid: Vector3, n: Vector3, ids: number[]) => boolean): number {
  const p = [new Vector3(), new Vector3(), new Vector3()];
  let good = 0;
  let all = 0;
  for (let t = 0; t < b.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => b.indices[t + k]!);
    ids.forEach((v, k) => p[k]!.fromArray(b.positions, v * 3));
    const n = p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!));
    const area = n.length();
    if (area < 1e-12) continue;
    all += area;
    if (keep(p[0]!.clone().add(p[1]!).add(p[2]!).divideScalar(3), n.divideScalar(area), ids)) good += area;
  }
  return good / all;
}

async function hairTriangles(file: string): Promise<number> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(new URL(`../../src/assets/${file}.glb`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
  const count = (prim: Primitive) => {
    const region = prim.getAttribute('_REGION')!;
    const index = prim.getIndices()!;
    let n = 0;
    for (let i = 0; i < index.getCount(); i += 3) if (Math.round(region.getScalar(index.getScalar(i))) === REGION.hair) n++;
    return n;
  };
  return doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + count(p), 0);
}

describe.each([['m', 17_000], ['f', 18_000]] as const)('la coupe en mèches (%s)', (name, budget) => {
  const f = FIGURE[name].face;

  // La première demande calcule les grilles de la tête : bien plus long qu'un test.
  beforeAll(() => {
    hairPoints(f);
    hairPoints(f, hairCover);
    style(name, true);
    style(name, false);
  }, 240_000);

  it('n’ajoute que des cheveux', () => {
    expect(new Set(style(name, true).regions)).toEqual(new Set([REGION.hair]));
  });

  it('les personnages livrés restent sous leur budget de triangles (cils compris)', async () => {
    const suffix = name === 'f' ? '-f' : '';
    for (const file of ['avatar', 'runner', 'garage']) {
      const n = await hairTriangles(`${file}${suffix}`);
      expect(n, file).toBeGreaterThan(5_000);
      expect(n, file).toBeLessThanOrEqual(budget);
    }
  });

  it('sous le casque, rien de ce qu’il couvre ne le traverse', () => {
    const free = hairPoints(f);
    const worn = hairPoints(f, hairCover);
    const through = worn.filter((p, i) => hairCover(...free[i]!) < -0.004 && hairCover(...p) > 0.001);
    expect(through.length).toBeLessThanOrEqual(worn.length / 1000);
  });

  it('les mèches du crâne regardent dehors : le jeu ne dessine que l’avant', () => {
    expect(share(style(name, false), (mid, n) => n.dot(mid.clone().sub(centre)) > 0)).toBeGreaterThan(0.98);
  });

  it('chaque face, queue de cheval comprise, regarde du côté de ses normales', () => {
    const b = style(name, true);
    const normal = new Vector3();
    expect(share(b, (_, n, ids) => ids.reduce((s, v) => s.add(normal.fromArray(b.normals, v * 3)), new Vector3()).dot(n) > 0)).toBeGreaterThan(0.98);
  });
});
