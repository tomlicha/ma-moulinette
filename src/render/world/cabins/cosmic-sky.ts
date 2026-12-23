import * as THREE from 'three/webgpu';
import { cameraProjectionMatrix, color, dot, exp, float, fract, mix, modelViewMatrix, normalize, positionLocal, pow, screenCoordinate, smoothstep, time, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { forwardOf } from '../world-layout';
import type { Tones } from '../../core/ambiance';
import { cubeNoise } from '../../core/noise-texture';
import { buildMeteors } from './meteors';
import { buildStarField, MILKY_WAY } from './star-field';

/**
 * Le ciel d'un trajet en cabine, épuré : une nuit profonde, la Voie lactée et de très douces nébuleuses, des étoiles
 * fines (`star-field.ts`) et de rares étoiles filantes (`meteors.ts`). Le fond est calculé aux sommets de la voûte, pas à
 * chaque pixel. Il cache le ciel du parcours, ne se dessine que pendant un trajet (`veil` > 0), après le monde.
 */

/** La taille de la voûte ; à l'image elle est toujours au fond, quel que soit ce rayon. */
const RADIUS_M = 5900;
/** Après le monde (0) : le test de profondeur écarte tout ce qu'il cache. */
const RENDER_ORDER = 10;
/** L'avant dans le repère de la voûte, que `set` tourne vers le départ. */
const AHEAD = new THREE.Vector3(0, 0, -1);
/** Assez de sommets pour les détails du fond (les couloirs sombres de la Voie lactée, quelques degrés). */
const SEGMENTS: [number, number] = [128, 96];

export interface CosmicSky {
  mesh: THREE.Mesh;
  /** La force du ciel cosmique (0 : masqué) et le cap du départ, devant lequel se posent Voie lactée et étoiles filantes. */
  set(veil: number, heading: number): void;
  /** Fait filer les étoiles filantes. */
  update(dtS: number): void;
}

export function buildCosmicSky(tones: Tones): CosmicSky {
  const veil = uniform(0);

  const dir = normalize(positionLocal);

  // La nuit : indigo à l'horizon, presque noire au zénith.
  const deep = mix(color(0x191648), color(0x02030e), smoothstep(-0.02, 0.6, dir.y));
  const off = dot(dir, vec3(MILKY_WAY.x, MILKY_WAY.y, MILKY_WAY.z));
  const off2 = off.mul(off);

  // Des nébuleuses à peine teintées, qui dérivent lentement, surtout le long de la Voie lactée.
  const p = dir.mul(2.4).add(vec3(time.mul(0.004), time.mul(0.0015), time.mul(0.003)));
  const cloud = cubeNoise(p).add(cubeNoise(p.mul(2.2), 5.7).mul(0.5));
  const other = cubeNoise(p.mul(1.3), 9.3).add(cubeNoise(p.mul(2.9), 3.9).mul(0.4));
  const where = exp(off2.mul(-9)).mul(0.8).add(0.2);
  const nebula = color(0x7446c8)
    .mul(smoothstep(0, 0.9, cloud).mul(0.28))
    .add(color(0x1f8fae).mul(smoothstep(0.1, 0.9, other).mul(0.2)))
    .add(color(0xc0508f).mul(smoothstep(0.35, 1.1, cloud.add(other).mul(0.7)).mul(0.18)))
    .mul(where);

  // La Voie lactée : une bande laiteuse, plus chaude au cœur, coupée de poussières sombres.
  const dust = smoothstep(0, 0.5, cubeNoise(dir.mul(7), 4.4)).mul(exp(off2.mul(-110)));
  const milky = mix(color(0x8f9be0), color(0xf0dcc8), exp(off2.mul(-160)))
    .mul(exp(off2.mul(-36)).mul(0.17).add(exp(off2.mul(-8)).mul(0.045)))
    .mul(float(0.85).add(cubeNoise(dir.mul(5), 1.9).mul(0.5)))
    .mul(float(1).sub(dust.mul(0.8)));

  const base = mix(tones.horizon, tones.zenith, pow(dir.y.max(0), 0.55));
  const shade = varying(mix(base, deep.add(nebula).add(milky), veil));
  // Un grain d'un pas de gris casse les paliers des dégradés sombres.
  const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5).div(255);

  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
  material.colorNode = shade.add(grain) as unknown as NonNullable<THREE.MeshBasicNodeMaterial['colorNode']>;
  // Au fond de l'image (profondeur presque 1) : sans cela, la voûte passerait devant le relief à plus de 5,9 km.
  const clip = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionLocal, 1));
  material.vertexNode = vec4(clip.xy, clip.w.mul(0.999999), clip.w) as unknown as NonNullable<THREE.MeshBasicNodeMaterial['vertexNode']>;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS_M, ...SEGMENTS), material);
  mesh.renderOrder = RENDER_ORDER;
  mesh.frustumCulled = false;
  mesh.visible = false;

  const meteors = buildMeteors(veil);
  mesh.add(buildStarField(veil), meteors.mesh);

  let timeS = 0;
  return {
    mesh,
    set(k, heading) {
      if (k > 0 && !mesh.visible) {
        // Le départ : le ciel se tourne vers l'avant, et n'en bouge plus pendant que la cabine tourne.
        const f = forwardOf(heading);
        mesh.rotation.y = Math.atan2(-f.x, -f.z);
      }
      veil.value = k;
      mesh.visible = k > 0;
    },
    update(dtS) {
      if (!mesh.visible) return;
      timeS += dtS;
      meteors.update(timeS, AHEAD);
    },
  };
}
