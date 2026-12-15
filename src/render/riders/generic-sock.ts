import * as THREE from 'three/webgpu';

/** Le chemin de la chaussette, de son revers au bout du pied : debout, puis le talon, puis le pied vers l'avant (+Z). */
const PATH = [
  [0, 0.3, 0],
  [0, 0.17, 0],
  [0, 0.075, 0.012],
  [0, 0.047, 0.065],
  [0, 0.044, 0.15],
  [0, 0.046, 0.215],
] as const;
const ALONG = 72;
const AROUND = 28;
/** Part du chemin où le bout s'arrondit jusqu'à se fermer. */
const TOE = 0.12;

/** Rayon de la chaussette au point `t` (0 : revers, 1 : bout) : revers côtelé, cheville, talon plus large, bout fermé. */
function radius(t: number): number {
  const base = t < 0.07 ? 0.04 : THREE.MathUtils.lerp(0.036, 0.041, THREE.MathUtils.smoothstep(t, 0.3, 0.55));
  if (t <= 1 - TOE) return base;
  const u = (t - (1 - TOE)) / TOE;
  return base * Math.sqrt(Math.max(0, 1 - u * u));
}

/**
 * Une chaussette générique, posée sur le sol (y = 0), le pied vers +Z : la photo de la case des chaussettes. Le modèle du
 * personnage n'en a pas sous la chaussure, et Tom la veut seule, sans chaussure.
 */
export function sockGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(PATH.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const frames = curve.computeFrenetFrames(ALONG, false);
  const positions: number[] = [];
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= ALONG; i++) {
    const t = i / ALONG;
    curve.getPointAt(t, p);
    const r = radius(t);
    for (let j = 0; j < AROUND; j++) {
      const a = (j / AROUND) * Math.PI * 2;
      v.copy(p)
        .addScaledVector(frames.normals[i]!, Math.cos(a) * r)
        .addScaledVector(frames.binormals[i]!, Math.sin(a) * r);
      positions.push(v.x, v.y, v.z);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < ALONG; i++)
    for (let j = 0; j < AROUND; j++) {
      const a = i * AROUND + j;
      const b = i * AROUND + ((j + 1) % AROUND);
      index.push(a, a + AROUND, b, b, a + AROUND, b + AROUND);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox!.min.y, 0);
  g.computeVertexNormals();
  return g;
}
