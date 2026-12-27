import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { GLASSES_REGIONS, REGION } from '../../src/render/core/asset-contract.ts';
import { createIO } from './gltf.ts';

type P = [number, number, number];

/** Le segment [o, e] traverse-t-il le triangle (a, b, c) ? (Möller–Trumbore, bornes exclues.) */
function crosses(o: P, e: P, a: P, b: P, c: P) {
  const d = [e[0] - o[0], e[1] - o[1], e[2] - o[2]];
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const h = [d[1]! * e2[2]! - d[2]! * e2[1]!, d[2]! * e2[0]! - d[0]! * e2[2]!, d[0]! * e2[1]! - d[1]! * e2[0]!];
  const det = e1[0]! * h[0]! + e1[1]! * h[1]! + e1[2]! * h[2]!;
  if (Math.abs(det) < 1e-14) return false;
  const f = 1 / det;
  const s = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
  const u = f * (s[0]! * h[0]! + s[1]! * h[1]! + s[2]! * h[2]!);
  if (u < 0 || u > 1) return false;
  const q = [s[1]! * e1[2]! - s[2]! * e1[1]!, s[2]! * e1[0]! - s[0]! * e1[2]!, s[0]! * e1[1]! - s[1]! * e1[0]!];
  const v = f * (d[0]! * q[0]! + d[1]! * q[1]! + d[2]! * q[2]!);
  if (v < 0 || u + v > 1) return false;
  const t = f * (e2[0]! * q[0]! + e2[1]! * q[1]! + e2[2]! * q[2]!);
  return t > 0 && t < 1;
}

/** Casque, sangles et casquette : ce que les lunettes ne doivent pas traverser. */
const HEADGEAR = new Set<number>([REGION.helmet, REGION.helmetAlt, REGION.liner, REGION.helmetLiner]);

describe.each(['avatar', 'garage', 'runner'])('%s.glb : les lunettes passent sans traverser le casque ni ses sangles', async (name) => {
  const io = await createIO();
  const doc = await io.readBinary(new Uint8Array(await readFile(new URL(`../../src/assets/${name}.glb`, import.meta.url))));
  const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
  const [Pa, Ra, I] = [prim.getAttribute('POSITION')!, prim.getAttribute('_REGION')!, prim.getIndices()!];
  // Positions quantifiées : une même transformation affine pour tout le maillage, les croisements n'en dépendent pas.
  const pos = Array.from({ length: Pa.getCount() }, (_, i) => Pa.getElement(i, []) as P);
  const reg = Array.from({ length: Pa.getCount() }, (_, i) => Math.round(Ra.getScalar(i)));
  const tris: number[][] = [];
  for (let t = 0; t < I.getCount(); t += 3) tris.push([I.getScalar(t), I.getScalar(t + 1), I.getScalar(t + 2)]);
  const gear = tris.filter((tri) => tri.every((i) => HEADGEAR.has(reg[i]!)));

  it.each(Object.entries(GLASSES_REGIONS))('%s', (_model, regions) => {
    const mine = new Set<number>([REGION[regions.lens], REGION[regions.frame]]);
    const glass = tris.filter((tri) => tri.every((i) => mine.has(reg[i]!)));
    expect(glass.length).toBeGreaterThan(100);
    // Seuls les triangles du casque proches des lunettes comptent.
    const lo = [0, 1, 2].map((k) => Math.min(...glass.flat().map((i) => pos[i]![k]!)));
    const hi = [0, 1, 2].map((k) => Math.max(...glass.flat().map((i) => pos[i]![k]!)));
    const near = gear.filter((tri) => [0, 1, 2].every((k) => Math.max(...tri.map((i) => pos[i]![k]!)) >= lo[k]! && Math.min(...tri.map((i) => pos[i]![k]!)) <= hi[k]!));
    let hits = 0;
    for (const tri of glass)
      for (const [i, j] of [[0, 1], [1, 2], [2, 0]] as const)
        for (const [a, b, c] of near) if (crosses(pos[tri[i]!]!, pos[tri[j]!]!, pos[a!]!, pos[b!]!, pos[c!]!)) hits++;
    expect(hits).toBe(0);
  });
});
