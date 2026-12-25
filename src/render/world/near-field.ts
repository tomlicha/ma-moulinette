import * as THREE from 'three/webgpu';
import { drain, type Steps } from '../../shared/util/background';

/**
 * Le mobilier fixe du réseau (piquets, glissières, panneaux, maisons, pylônes…) ne se dessine qu'autour du cycliste.
 *
 * Construit en un lot d'instances par sorte d'objet pour tout le réseau, il était dessiné en entier à chaque image, et
 * deux fois de plus pour les deux cascades d'ombre : 650 000 triangles et 500 appels de dessin pour le seul bord de route,
 * où que l'on roule (banc du 3 décembre 2026, profil des écrans tactiles). Ici, chaque lot est recoupé par cases de terrain
 * qui ont leur vraie sphère englobante (la caméra et les ombres écartent alors celles qu'elles ne voient pas), et tout ce
 * qui est plus loin que sa portée est masqué.
 *
 * Portée d'un objet : `userData.reachM` d'un objet ou d'un de ses parents, sinon celle donnée à `adopt`.
 */

/** Côté d'une case de terrain, en m. */
const CELL_M = 250;
/** On ne recalcule qu'après un déplacement de cette longueur, en m. */
const STEP_M = 20;
/** Un maillage plus grand que ceci (ruban de chaussée, pistes de ski) reste toujours affiché : il couvre trop de terrain. */
const LARGE_M = 60;

interface Item {
  obj: THREE.Object3D;
  x: number;
  z: number;
  /** Rayon de l'objet, en m : la portée se mesure jusqu'à son bord. */
  r: number;
  reach: number;
}

export class NearField {
  private readonly items: Item[] = [];
  private last: { x: number; z: number } | undefined;

  /** Nombre d'objets suivis (cases d'instances et maillages). */
  get size(): number {
    return this.items.length;
  }

  /** Prend en charge le mobilier fixe de `root` : à appeler une fois, `root` construit, avant de l'ajouter à la scène. */
  adopt(root: THREE.Object3D, reachM: number): void {
    drain(this.adoptSteps(root, reachM));
  }

  /**
   * `adopt` par étapes : un lot d'instances de bord de route compte des dizaines de milliers de positions à ranger par
   * case (une clé en chaîne chacune), 20 ms et plus en un bloc sur ordinateur.
   */
  *adoptSteps(root: THREE.Object3D, reachM: number): Steps {
    root.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    for (const mesh of meshes) {
      // `NearbyInstances` recompacte ces lots lui-même : les recouper l'en priverait.
      if (mesh.userData.nearby) continue;
      yield;
      const reach = reachOf(mesh, reachM);
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
        for (const tile of yield* splitByCellSteps(mesh as THREE.InstancedMesh)) this.track(tile, reach);
      } else {
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        const s = mesh.geometry.boundingSphere!.clone().applyMatrix4(mesh.matrixWorld);
        if (s.radius > LARGE_M) continue;
        this.items.push({ obj: mesh, x: s.center.x, z: s.center.z, r: s.radius, reach });
      }
    }
    this.last = undefined;
  }

  /** Le cycliste est en (`x`, `z`) : montre ce qui est à portée, masque le reste. */
  update(x: number, z: number): void {
    if (this.last && Math.hypot(x - this.last.x, z - this.last.z) < STEP_M) return;
    this.last = { x, z };
    for (const it of this.items) it.obj.visible = Math.hypot(it.x - x, it.z - z) - it.r <= it.reach;
  }

  private track(tile: THREE.InstancedMesh, reach: number) {
    const s = tile.boundingSphere!.clone().applyMatrix4(tile.matrixWorld);
    this.items.push({ obj: tile, x: s.center.x, z: s.center.z, r: s.radius, reach });
  }
}

function reachOf(o: THREE.Object3D, fallback: number): number {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    const r = p.userData.reachM;
    if (typeof r === 'number') return r;
  }
  return fallback;
}

/**
 * Recoupe un lot d'instances par case de terrain (d'après la position de chaque instance) : un lot par case, mêmes
 * géométrie et matériau, à la place de l'original. Chaque case a sa sphère englobante et redevient élaguable. Un lot vide
 * est retiré.
 */
export function splitByCell(mesh: THREE.InstancedMesh, cellM = CELL_M): THREE.InstancedMesh[] {
  return drain(splitByCellSteps(mesh, cellM));
}

/** Instances rangées entre deux pauses : une clé en chaîne chacune (≈ 1 µs), la tranche reste sous 2 ms. */
const PER_SLICE = 1024;

/** `splitByCell` par étapes. */
export function* splitByCellSteps(mesh: THREE.InstancedMesh, cellM = CELL_M): Steps<THREE.InstancedMesh[]> {
  const parent = mesh.parent;
  mesh.updateMatrixWorld(true);
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const cells = new Map<string, number[]>();
  for (let i = 0; i < mesh.count; i++) {
    if (i % PER_SLICE === PER_SLICE - 1) yield;
    mesh.getMatrixAt(i, m);
    p.setFromMatrixPosition(m).applyMatrix4(mesh.matrixWorld);
    const key = `${Math.floor(p.x / cellM)},${Math.floor(p.z / cellM)}`;
    let list = cells.get(key);
    if (!list) cells.set(key, (list = []));
    list.push(i);
  }
  if (cells.size === 0) {
    parent?.remove(mesh);
    return [];
  }
  const tiles: THREE.InstancedMesh[] = [];
  if (cells.size === 1) {
    tiles.push(mesh);
  } else {
    const color = new THREE.Color();
    for (const list of cells.values()) {
      const tile = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length);
      for (const [k, i] of list.entries()) {
        if (k % PER_SLICE === PER_SLICE - 1) yield;
        mesh.getMatrixAt(i, m);
        tile.setMatrixAt(k, m);
        if (mesh.instanceColor) {
          mesh.getColorAt(i, color);
          tile.setColorAt(k, color);
        }
      }
      tile.castShadow = mesh.castShadow;
      tile.receiveShadow = mesh.receiveShadow;
      tile.renderOrder = mesh.renderOrder;
      tile.name = mesh.name;
      tile.position.copy(mesh.position);
      tile.quaternion.copy(mesh.quaternion);
      tile.scale.copy(mesh.scale);
      tiles.push(tile);
      yield;
    }
    parent?.remove(mesh);
    for (const t of tiles) parent?.add(t);
  }
  for (const t of tiles) {
    t.computeBoundingSphere();
    t.frustumCulled = true;
    t.updateMatrixWorld(true);
  }
  return tiles;
}
