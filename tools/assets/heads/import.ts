/**
 * Des parties écrites par Blender (`blender/head.py`) aux têtes versionnées `head-m.glb` et `head-f.glb`, que la
 * fabrication des avatars lit : le build n'a pas besoin de Blender.
 *
 *   node --import ./tools/ts-resolve.mjs tools/assets/heads/import.ts <dossier de l'export> <m|f>
 */
import { Document } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { readFile, writeFile } from 'node:fs/promises';
import { createIO } from '../gltf.ts';

/** Du repère de Blender (origine entre les yeux, f vers l'avant, z vers le haut) à celui de la tête (head.ts). */
const Y0 = 0.0112;
const Z0 = 0.0862;

/** Triangles gardés par partie : assez pour le bord des sourcils et des lèvres, les sillons des cheveux. */
const TARGETS: Record<string, number> = { skin: 80_000, hair: 7_000, lash: Infinity };
/** Poids de la couleur dans la simplification : elle garde des triangles fins là où la peinture change. */
const COLOUR_WEIGHT = 2;

const [dir, figure] = process.argv.slice(2);
if (!dir || (figure !== 'm' && figure !== 'f')) throw new Error('import.ts <dossier de l’export> <m|f>');

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;

const floats = async (name: string) => {
  const raw = await readFile(`${dir}/${name}`);
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
};

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('head');

for (const [part, target] of Object.entries(TARGETS)) {
  const [pos, col, idx] = await Promise.all([floats(`${part}.pos`), floats(`${part}.col`), floats(`${part}.idx`)]);
  let indices: Uint32Array = new Uint32Array(idx.buffer);
  const positions = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) positions.set([pos[i]!, pos[i + 2]! + Y0, pos[i + 1]! + Z0], i);
  if (indices.length / 3 > target) {
    const w = [COLOUR_WEIGHT, COLOUR_WEIGHT, COLOUR_WEIGHT];
    [indices] = MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, col, 3, w, null, target * 3, 0.005);
  }
  // Seuls les sommets encore utilisés.
  const remap = new Map<number, number>();
  const out = Uint32Array.from(indices, (i) => {
    let n = remap.get(i);
    if (n === undefined) remap.set(i, (n = remap.size));
    return n;
  });
  const p = new Float32Array(remap.size * 3);
  const c = new Float32Array(remap.size * 3);
  for (const [from, to] of remap) {
    p.set(positions.subarray(from * 3, from * 3 + 3), to * 3);
    c.set(col.subarray(from * 3, from * 3 + 3), to * 3);
  }
  const acc = (type: 'SCALAR' | 'VEC3', array: Float32Array | Uint32Array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', p)).setAttribute('COLOR_0', acc('VEC3', c)).setIndices(acc('SCALAR', out));
  scene.addChild(doc.createNode(part).setMesh(doc.createMesh(part).addPrimitive(prim)));
  console.log(`${part}  ${remap.size} sommets  ${out.length / 3} triangles`);
}

await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ pattern: /^(POSITION|COLOR_0)$/, quantizationVolume: 'mesh', quantizeColor: 12 }));
doc.createExtension(KHRMeshQuantization).setRequired(true);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
const io = await createIO();
const glb = await io.writeBinary(doc);
await writeFile(new URL(`head-${figure}.glb`, import.meta.url), glb);
console.log(`head-${figure}.glb  ${(glb.byteLength / 1024).toFixed(0)} Ko`);
