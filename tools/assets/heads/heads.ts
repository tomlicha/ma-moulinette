/**
 * Les têtes modelées des deux personnages (`head-m.glb`, `head-f.glb`, voir README.md), dans le repère de la tête
 * (head.ts) : la peau (une surface fermée), la coupe de cheveux et les cils, chaque sommet avec sa couleur linéaire.
 */
import { readFile } from 'node:fs/promises';
import { Vector3, Matrix4 } from 'three';
import type { Figure } from '../../../src/shared/figure.ts';
import { createIO } from '../gltf.ts';

export interface HeadPart {
  positions: Float32Array;
  indices: Uint32Array;
  colours: Float32Array;
}

export interface HeadAsset {
  skin: HeadPart;
  hair: HeadPart;
  lash: HeadPart;
}

async function read(figure: Figure): Promise<HeadAsset> {
  const io = await createIO();
  const doc = await io.readBinary(new Uint8Array(await readFile(new URL(`head-${figure}.glb`, import.meta.url))));
  const part = (name: keyof HeadAsset): HeadPart => {
    const node = doc.getRoot().listNodes().find((n) => n.getName() === name);
    const prim = node?.getMesh()?.listPrimitives()[0];
    if (!node || !prim) throw new Error(`head-${figure}.glb : partie ${name} absente`);
    const P = prim.getAttribute('POSITION')!;
    const C = prim.getAttribute('COLOR_0')!;
    const world = new Matrix4().fromArray(node.getWorldMatrix());
    const v = new Vector3();
    const positions = new Float32Array(P.getCount() * 3);
    const colours = new Float32Array(P.getCount() * 3);
    const e: number[] = [];
    for (let i = 0; i < P.getCount(); i++) {
      positions.set(v.fromArray(P.getElement(i, e)).applyMatrix4(world).toArray(), i * 3);
      colours.set(C.getElement(i, e).slice(0, 3), i * 3);
    }
    return { positions, colours, indices: new Uint32Array(prim.getIndices()!.getArray()!) };
  };
  return { skin: part('skin'), hair: part('hair'), lash: part('lash') };
}

export const HEADS: Record<Figure, HeadAsset> = { m: await read('m'), f: await read('f') };
