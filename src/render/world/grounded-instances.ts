import type * as THREE from 'three/webgpu';
import { LATENT_LOT } from '../core/precompile';

/**
 * Des instances posées sur le relief exact, partout dans le monde : seules celles dont le sol est dessiné s'affichent.
 * Au-delà des morceaux de terrain, il n'y a que le relief lointain, posé plus bas : elles y flotteraient, et les nappes
 * des lacs, qui débordent sous la berge, les entoureraient d'eau.
 */
export class GroundedInstances {
  private readonly lots: { mesh: THREE.InstancedMesh; count: number; matrices: Float32Array; colors: Float32Array | undefined }[];
  private seen = -1;

  constructor(meshes: readonly THREE.InstancedMesh[]) {
    for (const mesh of meshes) mesh.userData[LATENT_LOT] = true;
    this.lots = meshes.map((mesh) => ({
      mesh,
      count: mesh.count,
      matrices: (mesh.instanceMatrix.array as Float32Array).slice(0, mesh.count * 16),
      colors: mesh.instanceColor ? (mesh.instanceColor.array as Float32Array).slice(0, mesh.count * 3) : undefined,
    }));
  }

  /** `ground` : le terrain dessiné ; rien n'est refait tant que sa `revision` ne change pas. */
  update(ground: { revision: number; covers(x: number, z: number): boolean }): void {
    if (ground.revision === this.seen) return;
    this.seen = ground.revision;
    for (const { mesh, count, matrices, colors } of this.lots) {
      let n = 0;
      for (let i = 0; i < count; i++) {
        if (!ground.covers(matrices[i * 16 + 12]!, matrices[i * 16 + 14]!)) continue;
        (mesh.instanceMatrix.array as Float32Array).set(matrices.subarray(i * 16, i * 16 + 16), n * 16);
        if (colors) (mesh.instanceColor!.array as Float32Array).set(colors.subarray(i * 3, i * 3 + 3), n * 3);
        n++;
      }
      mesh.count = n;
      mesh.visible = n > 0; // un lot vide ne se dessine pas, ni ne se prépare au lancement (`compileLatentLots` s'en charge ensuite)
      mesh.instanceMatrix.needsUpdate = true;
      if (colors) mesh.instanceColor!.needsUpdate = true;
    }
  }
}
