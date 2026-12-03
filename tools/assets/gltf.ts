/** Écriture des modèles en glTF binaire (.glb), compressés en meshopt. */
import { Document, NodeIO, type Buffer as GBuffer, type Material, type Mesh } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { DEFAULT_FINISH, REGION_NAMES, SHADOW_SUFFIX } from '../../src/render/core/asset-contract.ts';
import type { MeshBuilder } from './mesh.ts';

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Palette par défaut en couleurs linéaires, pour `COLOR_0`. */
const DEFAULT_LINEAR = REGION_NAMES.map((name) => {
  const hex = DEFAULT_FINISH[name].color;
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => srgbToLinear(v / 255));
});

export class GlbWriter {
  readonly doc = new Document();
  readonly buffer: GBuffer;
  readonly material: Material;

  constructor() {
    this.buffer = this.doc.createBuffer();
    // Une seule matière : la couleur vient des zones (COLOR_0 ici, palette du coureur dans le moteur).
    this.material = this.doc.createMaterial('regions').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.5).setMetallicFactor(0);
  }

  mesh(name: string, b: MeshBuilder, skinned = false): Mesh {
    const doc = this.doc;
    const n = b.positions.length / 3;
    const acc = (type: 'SCALAR' | 'VEC3' | 'VEC4', array: Float32Array | Uint16Array | Uint32Array) =>
      doc.createAccessor().setType(type).setArray(array).setBuffer(this.buffer);
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set(DEFAULT_LINEAR[b.regions[i]!]!, i * 3);
    const prim = doc
      .createPrimitive()
      .setMaterial(this.material)
      .setAttribute('POSITION', acc('VEC3', new Float32Array(b.positions)))
      .setAttribute('NORMAL', acc('VEC3', new Float32Array(b.normals)))
      .setAttribute('COLOR_0', acc('VEC3', colors))
      .setAttribute('_REGION', acc('SCALAR', new Float32Array(b.regions)))
      .setAttribute('_AO', acc('SCALAR', b.ao.length === n ? new Float32Array(b.ao) : new Float32Array(n).fill(1)))
      .setIndices(acc('SCALAR', n > 65535 ? new Uint32Array(b.indices) : new Uint16Array(b.indices)));
    if (skinned) {
      prim.setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(b.joints)));
      prim.setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(b.weights)));
    }
    return doc.createMesh(name).addPrimitive(prim);
  }

  private readonly shadowRequests: { mesh: Mesh; ratio: number; errorM: number; extent: number }[] = [];
  /** Triangles de chaque silhouette d'ombre écrite, par nom de maillage (connu après `write`). */
  readonly shadowTriangles: Record<string, number> = {};

  /**
   * Demande la silhouette d'ombre de `mesh` (contrat : nœud `<nom>_shadow`, voir `asset-contract.ts`), écrite par
   * `write` : les mêmes sommets que le maillage complet (rien de plus dans le fichier qu'une liste de triangles), mais
   * beaucoup moins de triangles. Les coutures de couleur (sommets dédoublés) sont recousues par position avant la
   * simplification, pour qu'elles ne la freinent pas, et les morceaux détachés plus petits que l'écart toléré (yeux,
   * boucles…) disparaissent : l'ombre n'en garde rien.
   *
   * `ratio` : part des triangles visée ; `errorM` : écart toléré en mètres (un texel de la première cascade d'ombre
   * en fait 2 à 4 cm).
   */
  shadow(mesh: Mesh, ratio: number, errorM: number) {
    this.shadowRequests.push({ mesh, ratio, errorM, extent: extentOf(mesh) });
  }

  /**
   * Silhouettes ajoutées après la quantification : elle réordonne et recode les sommets maillage par maillage, et
   * dédoublerait ceux qu'une silhouette partagerait avant elle. Le nœud de la silhouette est le voisin de celui du
   * maillage complet, avec le même placement (qui porte la déquantification) et le même squelette.
   */
  private async writeShadows() {
    await MeshoptSimplifier.ready;
    const doc = this.doc;
    for (const { mesh, ratio, errorM, extent } of this.shadowRequests) {
      const node = doc.getRoot().listNodes().find((n) => n.getMesh() === mesh);
      if (!node) throw new Error(`silhouette d'ombre : maillage ${mesh.getName()} sans nœud`);
      const src = mesh.listPrimitives()[0]!;
      const pos = src.getAttribute('POSITION')!;
      const n = pos.getCount();
      const positions = new Float32Array(n * 3);
      const e: number[] = [];
      for (let i = 0; i < n; i++) positions.set(pos.getElement(i, e), i * 3);
      // Écart en unités quantifiées : l'échelle se lit sur l'étendue du maillage, avant et après.
      const scale = extent / extentOf(mesh);
      const remap = MeshoptSimplifier.generatePositionRemap(positions, 3);
      const indices = Uint32Array.from(src.getIndices()!.getArray()!, (i) => remap[i]!);
      const target = Math.max(3, Math.floor((indices.length * ratio) / 3) * 3);
      const [out] = MeshoptSimplifier.simplify(indices, positions, 3, target, errorM / scale, ['ErrorAbsolute', 'Prune']);
      const name = `${mesh.getName()}${SHADOW_SUFFIX}`;
      const prim = doc.createPrimitive().setMaterial(this.material);
      for (const semantic of src.listSemantics()) prim.setAttribute(semantic, src.getAttribute(semantic));
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(n > 65535 ? out : Uint16Array.from(out)).setBuffer(this.buffer));
      const shadow = doc
        .createNode(name)
        .setMesh(doc.createMesh(name).addPrimitive(prim))
        .setTranslation(node.getTranslation())
        .setRotation(node.getRotation())
        .setScale(node.getScale())
        .setSkin(node.getSkin());
      const parent = node.getParentNode();
      if (parent) parent.addChild(shadow);
      else for (const scene of doc.getRoot().listScenes()) if (scene.listChildren().includes(node)) scene.addChild(shadow);
      this.shadowTriangles[mesh.getName()] = out.length / 3;
    }
  }

  async write(path: string): Promise<Uint8Array> {
    const doc = this.doc;
    await MeshoptEncoder.ready;
    await doc.transform(
      reorder({ encoder: MeshoptEncoder }),
      // `_REGION` et `_AO` restent en flottant : quantifiés, ils deviendraient des entiers normalisés que le moteur lirait mal.
      quantize({ pattern: /^(POSITION|NORMAL|COLOR_0|JOINTS_0|WEIGHTS_0)$/, quantizationVolume: 'mesh' }),
    );
    await this.writeShadows();
    doc.createExtension(KHRMeshQuantization).setRequired(true);
    doc
      .createExtension(EXTMeshoptCompression)
      .setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    const io = await createIO();
    const glb = await io.writeBinary(doc);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(path, glb);
    return glb;
  }
}

/** Plus grande dimension de la boîte du maillage, dans les unités de son accesseur de positions. */
function extentOf(mesh: Mesh): number {
  const pos = mesh.listPrimitives()[0]!.getAttribute('POSITION')!;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const e: number[] = [];
  for (let i = 0; i < pos.getCount(); i++) {
    pos.getElement(i, e);
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k]!, e[k]!);
      hi[k] = Math.max(hi[k]!, e[k]!);
    }
  }
  return Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!);
}

export async function createIO(): Promise<NodeIO> {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  return new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
}
