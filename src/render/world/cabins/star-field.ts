import * as THREE from 'three/webgpu';
import { abs, color, float, instancedBufferAttribute, length, max, mix, sin, smoothstep, step, time, uv, vec3 } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import { mulberry32 } from '../../core/noise';

/**
 * Les étoiles du ciel d'un trajet : des points fins posés sur la voûte, beaucoup de faibles, quelques vives à aigrettes,
 * plus serrées le long de la Voie lactée. Un seul appel de dessin : la carte ne calcule que les pixels des étoiles.
 */

/** Normale du grand cercle de la Voie lactée : elle monte en écharpe devant soi (avant : -z). */
export const MILKY_WAY = new THREE.Vector3(0.77, -0.62, -0.15).normalize();
export const STAR_COUNT = 7000;
/** Au-delà de tout relief (la caméra voit à 20 km) : il cache les étoiles qu'il doit cacher. */
const DOME_M = 15000;
/** Un peu sous l'horizon : la cabine monte haut. */
const LOWEST = -0.25;
/** Part des étoiles serrées autour de la Voie lactée. */
const BAND_SHARE = 0.4;
/** Au-dessus de cet éclat, un halo et des aigrettes. */
const BRIGHT = 0.9;

/** Pour chaque étoile : sa direction (x, y, z) et son éclat de 0 à 1. */
export function starCatalog(count = STAR_COUNT, seed = 7): { place: Float32Array; phase: Float32Array } {
  const rand = mulberry32(seed);
  const place = new Float32Array(count * 4);
  const phase = new Float32Array(count);
  const e1 = new THREE.Vector3(0, 1, 0).cross(MILKY_WAY).normalize();
  const e2 = new THREE.Vector3().crossVectors(MILKY_WAY, e1);
  const dir = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const inBand = i < count * BAND_SHARE;
    do {
      if (inBand) {
        const a = rand() * Math.PI * 2;
        // La somme de deux tirages serre les étoiles au milieu de la bande.
        dir.copy(e1).multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a)).addScaledVector(MILKY_WAY, (rand() + rand() - 1) * 0.2).normalize();
      } else {
        const y = LOWEST + (1 - LOWEST) * rand();
        const a = rand() * Math.PI * 2;
        const r = Math.sqrt(1 - y * y);
        dir.set(Math.cos(a) * r, y, Math.sin(a) * r);
      }
    } while (dir.y < LOWEST);
    // Une puissance élevée : la plupart à peine visibles ; celles de la bande, encore plus discrètes.
    place.set([dir.x, dir.y, dir.z, rand() ** 7 * (inBand ? 0.9 : 1)], i * 4);
    phase[i] = rand();
  }
  return { place, phase };
}

export function buildStarField(veil: Node<'float'>): THREE.Sprite {
  const { place, phase } = starCatalog();
  const star = instancedBufferAttribute(new THREE.InstancedBufferAttribute(place, 4), 'vec4') as unknown as Node<'vec4'>;
  const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(phase, 1), 'float') as unknown as Node<'float'>;
  const dir = star.xyz;
  const light = star.w;
  const bright = step(BRIGHT, light);
  // Angles en radians : le cœur fait un à trois pixels, le carré d'une étoile vive laisse la place à ses aigrettes.
  const core = light.mul(0.0016).add(0.0014);
  const quad = core.mul(mix(float(1.5), float(7), bright));

  const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  type M = THREE.SpriteNodeMaterial;
  material.positionNode = dir.mul(DOME_M) as unknown as NonNullable<M['positionNode']>;
  material.scaleNode = vec3(quad.mul(DOME_M * 2), quad.mul(DOME_M * 2), 1).xy as unknown as NonNullable<M['scaleNode']>;

  const p = uv().sub(0.5);
  const r = length(p);
  const inner = core.div(quad.mul(2));
  const dot = smoothstep(inner, inner.mul(0.25), r);
  const halo = smoothstep(0.5, 0, r).pow(3).mul(0.3);
  const thin = core.div(quad).mul(0.16);
  const ray = (across: Node<'float'>, along: Node<'float'>) => max(float(1).sub(abs(across).div(thin)), 0).mul(smoothstep(0.5, 0.04, abs(along)));
  const spikes = ray(p.x, p.y).add(ray(p.y, p.x)).mul(0.55);
  // Un scintillement lent et léger, et une étoile qui s'efface dans la brume au ras de l'horizon.
  const twinkle = float(1).sub(light.mul(0.3).add(0.06).mul(sin(time.mul(seed.mul(1.6).add(0.5)).add(seed.mul(40))).mul(0.5).add(0.5)));
  const clear = smoothstep(-0.03, 0.09, dir.y);
  const warm = mix(mix(color(0xd4e2ff), color(0xffffff), step(0.62, seed)), color(0xffe2b4), step(0.88, seed));
  material.colorNode = warm.mul(light.mul(0.9).add(0.75)) as unknown as NonNullable<M['colorNode']>;
  material.opacityNode = dot
    .mul(light.sqrt().mul(0.75).add(0.25))
    .add(halo.add(spikes).mul(bright))
    .mul(twinkle)
    .mul(clear)
    .mul(veil) as unknown as NonNullable<M['opacityNode']>;

  const sprite = new THREE.Sprite(material);
  sprite.name = 'étoiles';
  sprite.count = STAR_COUNT;
  sprite.frustumCulled = false;
  // Avant ce qui est transparent dans le monde (nuages, poussières), qui passe devant.
  sprite.renderOrder = -1;
  return sprite;
}
