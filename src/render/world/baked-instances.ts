import * as THREE from 'three/webgpu';

/**
 * Des maillages instanciés précalculés. Le monde se calcule à chaque lancement (immeubles, rues, mobilier : des milliers
 * d'instances décidées une fois pour toutes par le réseau) ; ici, le résultat s'écrit une fois à la compilation, puis se
 * relit comme des tampons : plus de calcul, seulement des copies.
 *
 * Format (petit-boutiste) : `BKI1`, la longueur de l'en-tête (u32), l'en-tête JSON, un bourrage jusqu'à 4 octets, puis
 * pour chaque maillage ses matrices (f32 × 16) et ses couleurs (f32 × 3) à la suite. Matrices et couleurs sont celles de
 * `InstancedMesh` telles quelles : la relecture est identique bit à bit à ce qu'on avait construit.
 */

const MAGIC = 0x31494b42; // « BKI1 »

interface Header {
  /** Pour chaque maillage : sa sorte de pièce et son nombre d'instances. */
  meshes: { part: string; count: number }[];
  /** Ce que l'appelant veut garder avec (JSON). */
  extras: unknown;
}

/** Écrit les maillages d'un groupe (`part` : le nom de la sorte, déduit du maillage). */
export function bakeInstances(group: THREE.Group, partOf: (mesh: THREE.InstancedMesh) => string, extras: unknown): ArrayBuffer {
  const meshes = group.children as THREE.InstancedMesh[];
  const header: Header = { meshes: meshes.map((m) => ({ part: partOf(m), count: m.count })), extras };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const start = 8 + json.length + ((4 - ((8 + json.length) % 4)) % 4);
  const floats = meshes.reduce((n, m) => n + m.count * 19, 0);
  const out = new ArrayBuffer(start + floats * 4);
  const view = new DataView(out);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, json.length, true);
  new Uint8Array(out, 8, json.length).set(json);
  let at = start;
  for (const m of meshes) {
    new Float32Array(out, at, m.count * 16).set(m.instanceMatrix.array.subarray(0, m.count * 16));
    at += m.count * 64;
    new Float32Array(out, at, m.count * 3).set(m.instanceColor!.array.subarray(0, m.count * 3));
    at += m.count * 12;
  }
  return out;
}

/** Relit des maillages : `make(part, count)` crée le maillage (géométrie, matériau, drapeaux) comme à la construction. */
export function inflateInstances(buffer: ArrayBuffer, make: (part: string, count: number) => THREE.InstancedMesh): { group: THREE.Group; extras: unknown } {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== MAGIC) throw new Error('maillages précalculés : format inconnu');
  const length = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, length))) as Header;
  let at = 8 + length + ((4 - ((8 + length) % 4)) % 4);
  const group = new THREE.Group();
  for (const { part, count } of header.meshes) {
    const mesh = make(part, count);
    (mesh.instanceMatrix.array as Float32Array).set(new Float32Array(buffer, at, count * 16));
    at += count * 64;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(buffer.slice(at, at + count * 12)), 3);
    at += count * 12;
    group.add(mesh);
  }
  return { group, extras: header.extras };
}
