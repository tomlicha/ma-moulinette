import type * as THREE from 'three/webgpu';
import { LATENT_LOT } from '../core/precompile';

/** On ne recalcule qu'après un déplacement de cette longueur, en m. */
const STEP_M = 20;

/**
 * Des instances qui ne se lisent que de près (portes, escaliers, balcons) : seules celles à moins de `reachM` du cycliste
 * sont dessinées, recompactées en tête de leur lot. Un seul appel de dessin par lot, à la différence de `NearField` qui
 * le recoupe par cases.
 */
export class NearbyInstances {
  private readonly lots: { mesh: THREE.InstancedMesh; count: number; matrices: Float32Array; colors: Float32Array | undefined }[];
  private last: { x: number; z: number } | undefined;

  constructor(
    meshes: readonly THREE.InstancedMesh[],
    private readonly reachM: number,
  ) {
    for (const mesh of meshes) mesh.userData[LATENT_LOT] = true;
    this.lots = meshes.map((mesh) => ({
      mesh,
      count: mesh.count,
      matrices: (mesh.instanceMatrix.array as Float32Array).slice(0, mesh.count * 16),
      colors: mesh.instanceColor ? (mesh.instanceColor.array as Float32Array).slice(0, mesh.count * 3) : undefined,
    }));
  }

  /** Le cycliste est en (`x`, `z`). */
  update(x: number, z: number): void {
    if (this.last && Math.hypot(x - this.last.x, z - this.last.z) < STEP_M) return;
    this.last = { x, z };
    for (const { mesh, count, matrices, colors } of this.lots) {
      let n = 0;
      for (let i = 0; i < count; i++) {
        if (Math.hypot(matrices[i * 16 + 12]! - x, matrices[i * 16 + 14]! - z) > this.reachM) continue;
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
