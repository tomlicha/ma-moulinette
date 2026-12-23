import * as THREE from 'three/webgpu';
import { abs, color, float, fract, instancedBufferAttribute, length, max, mix, positionView, sin, smoothstep, step, time, uv, vec3 } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import { mulberry32 } from '../../core/noise';

/**
 * De la poussière d'étoiles : des éclats à quatre branches, tous en un seul appel de dessin, dont la carte graphique
 * calcule la place, la taille et l'éclat à chaque image (aucun tampon renvoyé).
 */

export type F = Node<'float'>;
export type V = Node<'vec3'>;

/** Les quatre tirages fixes d'une poussière, dans [0, 1). */
export interface Seed {
  a: F;
  b: F;
  c: F;
  d: F;
}

export interface DustSpec {
  count: number;
  seed: number;
  /** Place dans le repère du groupe qui la porte. */
  place(s: Seed): V;
  /** Largeur de l'éclat, en m ; `tall` l'étire en hauteur (une étoile qui file). */
  size(s: Seed): F;
  tall?: number;
  /** Éclat de 0 à 1 (naissance, mort, scintillement). */
  glow(s: Seed): F;
}

/** Blanc bleuté, or, rose ou turquoise : la teinte d'une poussière ne change pas. */
export function starTint(pick: F): V {
  const warm = mix(color(0xcfe0ff), color(0xffdf8a), step(0.45, pick));
  return mix(mix(warm, color(0xff9fe0), step(0.72, pick)), color(0x8ff0ff), step(0.88, pick)) as unknown as V;
}

export function stardust(spec: DustSpec): THREE.Sprite {
  const rand = mulberry32(spec.seed);
  const data = new Float32Array(spec.count * 4);
  for (let i = 0; i < data.length; i++) data[i] = rand();
  const all = instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, 4), 'vec4') as unknown as Node<'vec4'>;
  const s: Seed = { a: all.x, b: all.y, c: all.z, d: all.w };

  const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  type Nodes = THREE.SpriteNodeMaterial;
  mat.positionNode = spec.place(s) as unknown as NonNullable<Nodes['positionNode']>;
  const size = spec.size(s);
  mat.scaleNode = (spec.tall ? vec3(size, size.mul(spec.tall), 1).xy : vec3(size, size, 1).xy) as unknown as NonNullable<Nodes['scaleNode']>;

  // Un cœur rond et quatre branches fines.
  const p = uv().sub(0.5);
  const core = smoothstep(0.34, 0, length(p));
  const rayX = max(float(1).sub(abs(p.x).mul(16)), 0).mul(max(float(1).sub(abs(p.y).mul(2)), 0));
  const rayY = max(float(1).sub(abs(p.y).mul(16)), 0).mul(max(float(1).sub(abs(p.x).mul(2)), 0));
  const shape = spec.tall ? smoothstep(0.5, 0, abs(p.x)).mul(smoothstep(0.5, 0.05, abs(p.y))) : core.mul(core).add(rayX.add(rayY).mul(0.75));
  const twinkle = float(0.7).add(sin(time.mul(s.d.mul(5).add(2)).add(s.d.mul(60))).mul(0.3));
  // Contre l'œil de la caméra, un éclat couvrirait l'écran : il s'efface.
  const near = smoothstep(0.8, 3.5, positionView.z.negate());
  mat.colorNode = starTint(fract(s.d.mul(7.13))).mul(1.6) as unknown as NonNullable<Nodes['colorNode']>;
  mat.opacityNode = shape.mul(spec.glow(s)).mul(twinkle).mul(near) as unknown as NonNullable<Nodes['opacityNode']>;

  const sprite = new THREE.Sprite(mat);
  sprite.count = spec.count;
  sprite.frustumCulled = false;
  return sprite;
}
