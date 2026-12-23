import * as THREE from 'three/webgpu';
import { drain, type Steps } from '../../shared/util/background';

/**
 * Les maillages d'un groupe qui partagent la même matière en un seul maillage : chacun est un appel de dessin, et le
 * moteur paie son coût par appel (≈ 30 µs sur ordinateur, quatre à cinq fois plus sur téléphone). Ni couleur ni matière
 * ne changent (contrairement à `mergeStatic`) : seuls se réunissent ceux qui, en plus de la matière, ont les mêmes
 * attributs, reçoivent et projettent l'ombre de la même façon, ont le même ordre de dessin, et sont posés sans
 * transformation (leurs sommets sont déjà dans le repère du groupe).
 */
export function mergeSharedMaterial(root: THREE.Object3D): void {
  drain(mergeSharedMaterialSteps(root));
}

/** Éléments copiés entre deux pauses : quelques ms au plus, même sur un téléphone. */
const COPIED_PER_SLICE = 200_000;

/**
 * `mergeSharedMaterial` par étapes : la chaussée et ses bas-côtés réunissent plus de 400 000 sommets, une quarantaine de
 * ms d'un bloc sur ordinateur (160 ms sur un téléphone, `tools/perf/world-steps.test.ts`). Une pause tous les
 * `COPIED_PER_SLICE` éléments copiés.
 */
export function* mergeSharedMaterialSteps(root: THREE.Object3D): Steps {
  const buckets = new Map<string, THREE.Mesh[]>();
  for (const child of root.children) {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.children.length || (mesh as THREE.InstancedMesh).isInstancedMesh) continue;
    mesh.updateMatrix(); // une position posée mais pas encore appliquée compte aussi
    if (!mesh.matrix.equals(IDENTITY) || mesh.geometry.groups.length) continue;
    const g = mesh.geometry;
    const key = JSON.stringify([
      (mesh.material as THREE.Material).uuid,
      mesh.castShadow,
      mesh.receiveShadow,
      mesh.renderOrder,
      mesh.frustumCulled,
      mesh.visible,
      Object.keys(g.attributes).sort(),
      !!g.index,
    ]);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(mesh);
    else buckets.set(key, [mesh]);
  }
  for (const meshes of buckets.values()) {
    if (meshes.length < 2) continue;
    yield;
    const merged = yield* mergeGeometriesSteps(meshes.map((m) => m.geometry));
    if (!merged) continue; // des attributs de types différents : on laisse tel quel
    const first = meshes[0]!;
    const one = new THREE.Mesh(merged, first.material);
    one.name = first.name;
    one.castShadow = first.castShadow;
    one.receiveShadow = first.receiveShadow;
    one.renderOrder = first.renderOrder;
    one.frustumCulled = first.frustumCulled;
    one.visible = first.visible;
    for (const m of meshes) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    root.add(one);
  }
}

const IDENTITY = new THREE.Matrix4();

/**
 * `mergeGeometries` (BufferGeometryUtils) par morceaux : mêmes attributs, même index, mêmes types, sinon `null` ; sans
 * groupes ni cibles de morphing, que les maillages réunis ici n'ont pas.
 */
function* mergeGeometriesSteps(geometries: readonly THREE.BufferGeometry[]): Steps<THREE.BufferGeometry | null> {
  const first = geometries[0]!;
  const names = Object.keys(first.attributes);
  const indexed = first.index !== null;
  for (const g of geometries) {
    if ((g.index !== null) !== indexed || Object.keys(g.attributes).length !== names.length || Object.keys(g.morphAttributes).length) return null;
    for (const name of names) {
      const a = g.attributes[name] as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
      const b = first.attributes[name] as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
      if (!a || 'isInterleavedBufferAttribute' in a || 'isInterleavedBufferAttribute' in b || a.itemSize !== b.itemSize || a.normalized !== b.normalized || a.array.constructor !== b.array.constructor) return null;
    }
  }
  const merged = new THREE.BufferGeometry();
  let copied = 0;
  for (const name of names) {
    const proto = first.attributes[name] as THREE.BufferAttribute;
    const Type = proto.array.constructor as new (n: number) => THREE.TypedArray;
    const out = new Type(geometries.reduce((n, g) => n + g.attributes[name]!.array.length, 0));
    let at = 0;
    for (const g of geometries) {
      const array = g.attributes[name]!.array;
      (out as Float32Array).set(array as Float32Array, at);
      at += array.length;
      copied += array.length;
      if (copied >= COPIED_PER_SLICE) {
        copied = 0;
        yield;
      }
    }
    merged.setAttribute(name, new THREE.BufferAttribute(out, proto.itemSize, proto.normalized));
  }
  if (indexed) {
    const vertices = geometries.reduce((n, g) => n + g.getAttribute('position').count, 0);
    const out = vertices > 65535 ? new Uint32Array(geometries.reduce((n, g) => n + g.index!.count, 0)) : new Uint16Array(geometries.reduce((n, g) => n + g.index!.count, 0));
    let at = 0;
    let base = 0;
    for (const g of geometries) {
      const source = g.index!.array;
      for (let i = 0; i < source.length; i++) {
        out[at++] = source[i]! + base;
        if (at % COPIED_PER_SLICE === 0) yield;
      }
      base += g.getAttribute('position').count;
    }
    merged.setIndex(new THREE.BufferAttribute(out, 1));
  }
  return merged;
}
