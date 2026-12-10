import * as THREE from 'three/webgpu';
import { centerOf, OBJECTS } from '../../domain/garage/layout';
import { RegionMaterial, type Kit } from '../core/region-material';
import { MAT_TOP } from './garage-room';

/** La paire de chaussures de course sur son paillasson (`shoes.glb`), aux couleurs de la tenue. */
export class GarageShoes {
  readonly mesh: THREE.Mesh;
  private readonly material = new RegionMaterial();

  constructor(model: THREE.Object3D) {
    let found: THREE.Mesh | undefined;
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) found ??= o as THREE.Mesh;
    });
    if (!found) throw new Error('shoes.glb sans maillage');
    this.material.flatShading = true; // les sommets sont partagés : les facettes viennent de la matière
    this.mesh = new THREE.Mesh(found.geometry, this.material);
    // La matrice du fichier porte la mise à l'échelle des positions quantifiées.
    found.matrixWorld.decompose(this.mesh.position, this.mesh.quaternion, this.mesh.scale);
    const [x, , z] = centerOf(OBJECTS.shoes);
    this.mesh.position.add(new THREE.Vector3(x, MAT_TOP, z));
    this.mesh.receiveShadow = true; // pas d'ombre portée : l'ombre de contact du paillasson suffit
  }

  paint(kit: Kit): void {
    this.material.paint(kit);
  }
}
