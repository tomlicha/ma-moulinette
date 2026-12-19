import * as THREE from 'three/webgpu';
import {
  cameraProjectionMatrix, cameraViewMatrix, color, cos, float, hash, instanceIndex, length, mix, mod, positionGeometry, sin, smoothstep, time, uniform, uv, varying, vec3, vec4,
} from 'three/tsl';
import type { Mood } from '../core/ambiance';
import { PALETTE } from '../core/palette';

/** Nombre de flocons, selon la qualité : de quoi voir tomber la neige sans charger le téléphone. */
export const SNOWFLAKES = { high: 5000, low: 2000 } as const;

/**
 * La force de la neige à la caméra : la part d'hiver à sa place (`WinterMask.at`), sauf la nuit. La route arc-en-ciel,
 * de nuit, passe au-dessus de Mont-Tremblant : ni flocons ni brume blanchie dans son ciel.
 */
export function snowIntensity(winterAtCamera: number, mood: Mood): number {
  return mood === 'night' ? 0 : winterAtCamera;
}

/** La boîte de neige qui suit la caméra, en m : chaque flocon y tombe en boucle. */
const BOX = new THREE.Vector3(50, 28, 50);
/** Vitesse de chute, en m/s, et dérive, en m : une neige calme, pas une tempête. */
const FALL_MS = 1.1;
const DRIFT_M = 0.4;
/** Taille d'un flocon à l'écran, en m, du plus petit au plus gros. */
const FLAKE_M = [0.1, 0.2] as const;
/** Opacité d'un flocon quand l'hiver est entier. */
const OPACITY = 0.85;

/**
 * Les flocons qui tombent autour du cycliste, à Montréal et à Mont-Tremblant en hiver. Un seul dessin : chaque flocon
 * est un petit disque tourné vers la caméra, placé, animé et enroulé dans sa boîte par la carte graphique, à partir de
 * son numéro et du temps. Le processeur ne pose, à chaque image, que la position de la caméra et l'intensité.
 */
export class Snowfall {
  readonly mesh: THREE.InstancedMesh;
  private readonly cam = uniform(new THREE.Vector3());
  private readonly strength = uniform(0);

  constructor(count: number) {
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const seed = vec3(hash(instanceIndex), hash(instanceIndex.add(7919)), hash(instanceIndex.add(15485)));
    const box = vec3(BOX.x, BOX.y, BOX.z);
    const fall = time.mul(FALL_MS).mul(mix(0.8, 1.2, seed.x));
    const drift = vec3(sin(time.mul(0.6).add(seed.y.mul(40))).mul(DRIFT_M), 0, cos(time.mul(0.5).add(seed.z.mul(40))).mul(DRIFT_M));
    const p = seed.mul(box).sub(vec3(0, fall, 0)).add(drift);
    const rel = mod(p.sub(this.cam), box).sub(box.mul(0.5));
    const view = cameraViewMatrix.mul(vec4(this.cam.add(rel), 1));
    const corner = positionGeometry.xy.mul(mix(FLAKE_M[0], FLAKE_M[1], seed.z));
    mat.vertexNode = cameraProjectionMatrix.mul(vec4(view.xy.add(corner), view.z, 1));
    // Pas de flocon qui apparaît d'un coup au bord de la boîte, ni qui frôle l'objectif.
    const reach = float(1).sub(smoothstep(0.75, 1, length(rel.xz).div(BOX.x / 2))).mul(smoothstep(2, 4.5, length(rel)));
    const disc = smoothstep(0.5, 0.2, length(uv().sub(0.5)));
    mat.colorNode = color(PALETTE.snowLit);
    mat.opacityNode = this.strength.mul(OPACITY).mul(varying(reach)).mul(disc);
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, count);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 10;
    this.mesh.visible = false;
  }

  /** L'intensité posée par le dernier `update`, de 0 à 1. */
  get intensity(): number {
    return this.strength.value;
  }

  /** Le centre de la boîte : la caméra au dernier `update`. */
  get center(): THREE.Vector3 {
    return this.cam.value;
  }

  /** À chaque image : la caméra, et la part d'hiver à sa place (0 : rien n'est dessiné). */
  update(camera: THREE.Vector3, intensity: number): void {
    this.cam.value.copy(camera);
    this.strength.value = intensity;
    this.mesh.visible = intensity > 0.01;
  }
}
