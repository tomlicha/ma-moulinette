import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MeshBuilder, oval, polyline } from './mesh.ts';

describe('balayage', () => {
  // Une bande plate (2 mm d'épaisseur, 20 mm de large) le long d'un chemin vertical.
  const band = (frontAt?: (s: number, p: Vector3) => Vector3) => {
    const b = new MeshBuilder();
    b.sweep({
      path: polyline([new Vector3(0, 0, 0), new Vector3(0, -0.1, 0)], 0),
      ds: 0.01,
      radial: 8,
      front: new Vector3(0, 0, 1),
      frontAt,
      section: (_s, th) => oval(th, 0.001, 0.001, 0.01, 0.01, 6),
      region: 0,
    });
    const xs = b.positions.filter((_, i) => i % 3 === 0);
    const zs = b.positions.filter((_, i) => i % 3 === 2);
    return { x: Math.max(...xs) - Math.min(...xs), z: Math.max(...zs) - Math.min(...zs) };
  };

  it('sans orientation donnée, l’épaisseur suit la direction « avant » de départ', () => {
    const { x, z } = band();
    expect(z).toBeCloseTo(0.002, 4);
    expect(x).toBeCloseTo(0.02, 4);
  });

  it('`frontAt` oriente chaque section : la bande se couche selon la direction donnée', () => {
    const { x, z } = band(() => new Vector3(1, 0, 0));
    expect(x).toBeCloseTo(0.002, 4);
    expect(z).toBeCloseTo(0.02, 4);
  });
});

describe('peinture par sommet', () => {
  const v = (x: number, paint?: [number, number, number]) => ({ p: new Vector3(x, 0, 0), n: new Vector3(0, 0, 1), region: 0, skin: { joints: [0], weights: [1] }, paint });

  it('garde trois valeurs par sommet, à zéro pour les pièces sans peinture posées avant', () => {
    const b = new MeshBuilder();
    b.addMesh([v(0), v(1), v(2)], [0, 1, 2]);
    b.addMesh([v(3, [0.5, 0, 0]), v(4, [0, -0.5, 0.25]), v(5)], [0, 1, 2]);
    expect(b.paint).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 0, -0.5, 0.25, 0, 0, 0]);
  });

  it('s’écrit dans le .glb (_PAINT), à zéro où rien n’est peint', async () => {
    const { GlbWriter, createIO } = await import('./gltf.ts');
    const { mkdtemp, readFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const b = new MeshBuilder();
    b.addMesh([v(0, [0.5, 0.25, -0.5]), v(1), v(2)], [0, 1, 2]);
    b.addMesh([v(3), v(4), v(5)], [0, 1, 2]); // sans peinture : le tableau reste plus court, l'écriture le complète
    const w = new GlbWriter();
    w.doc.createScene('s').addChild(w.doc.createNode('n').setMesh(w.mesh('m', b)));
    const out = join(await mkdtemp(join(tmpdir(), 'paint-')), 't.glb');
    await w.write(out);
    const doc = await (await createIO()).readBinary(new Uint8Array(await readFile(out)));
    const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
    const paint = prim.getAttribute('_PAINT')!;
    // Les positions sont quantifiées (et les sommets réordonnés) : on compte les peintures plutôt que de les situer.
    const all = Array.from({ length: paint.getCount() }, (_, i) => paint.getElement(i, []));
    expect(all).toHaveLength(6);
    expect(all.filter((t) => t[0] === 0.5 && t[1] === 0.25 && t[2] === -0.5)).toHaveLength(1);
    expect(all.filter((t) => t.every((c) => c === 0))).toHaveLength(5);
  });
});
