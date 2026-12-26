import * as THREE from 'three/webgpu';

/**
 * Des rubans posés sur le sol (chaussée d'en face de la 117, lignes de rive) précalculés : chaque sommet a cherché la
 * hauteur du relief à son pied, ce qui est tout le coût. Les sommets, les normales et les indices s'écrivent tels quels
 * à la compilation et se relisent comme des tampons.
 *
 * Format (petit-boutiste) : `BKR1`, la longueur de l'en-tête (u32), l'en-tête JSON `{ ribbons: [{ name, vertices,
 * indices }] }`, un bourrage à 4 octets, puis pour chaque ruban ses positions (f32 × 3), ses normales (f32 × 3) et ses
 * indices (u32).
 */

const MAGIC = 0x31524b42; // « BKR1 »

interface Header {
  ribbons: { name: string; vertices: number; indices: number }[];
}

export function bakeRibbons(ribbons: readonly { name: string; geometry: THREE.BufferGeometry }[]): ArrayBuffer {
  const header: Header = {
    ribbons: ribbons.map(({ name, geometry }) => ({ name, vertices: geometry.getAttribute('position').count, indices: geometry.getIndex()!.count })),
  };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const start = 8 + json.length + ((4 - ((8 + json.length) % 4)) % 4);
  const words = header.ribbons.reduce((n, r) => n + r.vertices * 6 + r.indices, 0);
  const out = new ArrayBuffer(start + words * 4);
  const view = new DataView(out);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, json.length, true);
  new Uint8Array(out, 8, json.length).set(json);
  let at = start;
  for (const { geometry } of ribbons) {
    const position = geometry.getAttribute('position').array as Float32Array;
    const normal = geometry.getAttribute('normal').array as Float32Array;
    const index = geometry.getIndex()!.array;
    new Float32Array(out, at, position.length).set(position);
    at += position.length * 4;
    new Float32Array(out, at, normal.length).set(normal);
    at += normal.length * 4;
    new Uint32Array(out, at, index.length).set(index);
    at += index.length * 4;
  }
  return out;
}

/** Les rubans relus, par nom. */
export function readRibbons(buffer: ArrayBuffer): Map<string, THREE.BufferGeometry> {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== MAGIC) throw new Error('rubans précalculés : format inconnu');
  const length = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, length))) as Header;
  let at = 8 + length + ((4 - ((8 + length) % 4)) % 4);
  const out = new Map<string, THREE.BufferGeometry>();
  for (const { name, vertices, indices } of header.ribbons) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(buffer.slice(at, at + vertices * 12)), 3));
    at += vertices * 12;
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(buffer.slice(at, at + vertices * 12)), 3));
    at += vertices * 12;
    g.setIndex(new THREE.Uint32BufferAttribute(new Uint32Array(buffer.slice(at, at + indices * 4)), 1));
    at += indices * 4;
    out.set(name, g);
  }
  return out;
}
