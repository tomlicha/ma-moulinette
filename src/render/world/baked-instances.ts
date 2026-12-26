import * as THREE from 'three/webgpu';

/**
 * Des maillages instanciés précalculés. Le monde se calcule à chaque lancement (immeubles, rues, mobilier : des milliers
 * d'instances décidées une fois pour toutes par le réseau) ; ici, le résultat s'écrit une fois à la compilation, puis se
 * relit comme des tampons : plus de calcul, seulement des copies.
 *
 * Format (petit-boutiste) : `BKI1`, la longueur de l'en-tête (u32), l'en-tête JSON, un bourrage jusqu'à 4 octets, puis
 * pour chaque maillage ses matrices (f32 × 16) et, s'il en a, ses couleurs (f32 × 3) à la suite, chaque bloc **trié par
 * octet** (voir `shuffle`). Matrices et couleurs sont celles de
 * `InstancedMesh` telles quelles : la relecture est identique bit à bit à ce qu'on avait construit.
 */

const MAGIC = 0x32494b42; // « BKI2 »

/**
 * Range les octets d'un bloc de `count` éléments de `stride` octets par plan : d'abord le premier octet de chaque élément,
 * puis le deuxième… Des valeurs voisines (une rangée de poteaux) partagent leurs octets de poids fort : le gzip, qui ne voit
 * que des suites, les compacte bien mieux. Une permutation : rien ne se perd.
 */
export function shuffleBytes(from: Uint8Array, count: number, stride: number): Uint8Array {
  const out = new Uint8Array(count * stride);
  for (let i = 0; i < count; i++) for (let k = 0; k < stride; k++) out[k * count + i] = from[i * stride + k]!;
  return out;
}

export function unshuffleBytes(planes: Uint8Array, count: number, stride: number): Uint8Array {
  const out = new Uint8Array(count * stride);
  for (let i = 0; i < count; i++) for (let k = 0; k < stride; k++) out[i * stride + k] = planes[k * count + i]!;
  return out;
}

function shuffle(source: Float32Array, count: number, stride: number): Uint8Array {
  return shuffleBytes(new Uint8Array(source.buffer, source.byteOffset, count * stride * 4), count, stride * 4);
}

function unshuffle(planes: Uint8Array, count: number, stride: number): Float32Array {
  const bytes = unshuffleBytes(planes, count, stride * 4);
  return new Float32Array(bytes.buffer, 0, count * stride);
}

interface Header {
  /** Pour chaque maillage : sa sorte de pièce et son nombre d'instances. */
  meshes: { part: string; count: number; color?: boolean }[];
  /** Ce que l'appelant veut garder avec (JSON). */
  extras: unknown;
}

/** Écrit les maillages d'un groupe (`part` : le nom de la sorte, déduit du maillage). */
export function bakeInstances(group: THREE.Group, partOf: (mesh: THREE.InstancedMesh) => string, extras: unknown): ArrayBuffer {
  return bakeLots(group.children as THREE.InstancedMesh[], partOf, extras);
}

/** Écrit des maillages instanciés quelconques : leurs matrices, et leurs couleurs par instance quand ils en ont. */
export function bakeLots(meshes: readonly THREE.InstancedMesh[], partOf: (mesh: THREE.InstancedMesh) => string, extras: unknown): ArrayBuffer {
  const header: Header = { meshes: meshes.map((m) => ({ part: partOf(m), count: m.count, ...(m.instanceColor ? { color: true } : {}) })), extras };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const start = 8 + json.length + ((4 - ((8 + json.length) % 4)) % 4);
  const floats = meshes.reduce((n, m) => n + m.count * (m.instanceColor ? 19 : 16), 0);
  const out = new ArrayBuffer(start + floats * 4);
  const view = new DataView(out);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, json.length, true);
  new Uint8Array(out, 8, json.length).set(json);
  let at = start;
  for (const m of meshes) {
    new Uint8Array(out, at, m.count * 64).set(shuffle(m.instanceMatrix.array.subarray(0, m.count * 16) as Float32Array, m.count, 16));
    at += m.count * 64;
    if (!m.instanceColor) continue;
    new Uint8Array(out, at, m.count * 12).set(shuffle(m.instanceColor.array.subarray(0, m.count * 3) as Float32Array, m.count, 3));
    at += m.count * 12;
  }
  return out;
}

/** Les instances d'un maillage relu : ses matrices et, s'il en avait, ses couleurs. */
export interface LotRecord {
  count: number;
  matrices: Float32Array;
  colors?: Float32Array;
}

function readHeader(buffer: ArrayBuffer): { header: Header; start: number } {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== MAGIC) throw new Error('maillages précalculés : format inconnu');
  const length = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, length))) as Header;
  return { header, start: 8 + length + ((4 - ((8 + length) % 4)) % 4) };
}

/** Relit les instances de chaque sorte (sans créer de maillage) : l'appelant garde ses géométries et ses matériaux. */
export function readLots(buffer: ArrayBuffer): { lots: (LotRecord & { part: string })[]; extras: unknown } {
  const { header, start } = readHeader(buffer);
  const lots: (LotRecord & { part: string })[] = [];
  let at = start;
  for (const { part, count, color } of header.meshes) {
    const record: LotRecord & { part: string } = { part, count, matrices: unshuffle(new Uint8Array(buffer, at, count * 64), count, 16) };
    at += count * 64;
    if (color) {
      record.colors = unshuffle(new Uint8Array(buffer, at, count * 12), count, 3);
      at += count * 12;
    }
    lots.push(record);
  }
  return { lots, extras: header.extras };
}

/** Remplit un maillage (créé à la capacité voulue) avec des instances relues. */
export function fillLot(mesh: THREE.InstancedMesh, record: LotRecord): void {
  (mesh.instanceMatrix.array as Float32Array).set(record.matrices);
  if (record.colors) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(record.colors), 3);
  mesh.count = record.count;
}

/** Relit des maillages : `make(part, count)` crée le maillage (géométrie, matériau, drapeaux) comme à la construction. */
export function inflateInstances(buffer: ArrayBuffer, make: (part: string, count: number) => THREE.InstancedMesh): { group: THREE.Group; extras: unknown } {
  const { lots, extras } = readLots(buffer);
  const group = new THREE.Group();
  for (const record of lots) {
    const mesh = make(record.part, record.count);
    (mesh.instanceMatrix.array as Float32Array).set(record.matrices);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(record.colors ?? new Float32Array(record.count * 3)), 3);
    group.add(mesh);
  }
  return { group, extras };
}
