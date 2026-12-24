import * as THREE from 'three/webgpu';
import { cameraProjectionMatrix, positionView, renderGroup, smoothstep as smoothstepNode, uniform, vec4 } from 'three/tsl';
import { smoothstep } from './noise';

/**
 * La route qui se cabre : à la projection seulement, ce qui est loin devant est relevé en côte et abaissé en descente.
 * Vue de dos, par une caméra qui suit la route, une côte ressemble à du plat ; ainsi elle se dresse devant le cycliste.
 * Ni le parcours, ni la physique, ni la caméra ne changent, et les ombres non plus (leurs caméras n'ont pas le réglage).
 * (docs/superpowers/specs/2026-12-24-route-qui-se-cabre-design.md)
 */

/** Pente ajoutée à l'image, en multiple de la pente annoncée (réglage « fort » choisi sur maquette). */
export const BEND_GAIN = 2.4;
/** Profondeurs devant la caméra où la déformation commence, puis atteint sa hauteur, en m. */
export const BEND_FROM_M = 7;
export const BEND_TO_M = 95;
/** Au-delà, la route ne se cabre pas davantage. */
export const BEND_MAX_GRADE_PCT = 12;
/** Raideur avec laquelle la déformation rejoint sa cible, en 1/s. */
const BEND_RATE = 1.5;
/** Marge derrière le cycliste et pas d'échantillonnage pour chercher une cabine, en m. */
const LIFT_BEHIND_M = 30;
const LIFT_STEP_M = 10;

/** Hauteur à ajouter loin devant (m) au cycliste en `distanceM` : nulle dans une cabine et à son approche. */
export function bendTarget(gradePct: number, distanceM: number, onLift: (distanceM: number) => boolean): number {
  for (let o = -LIFT_BEHIND_M; o <= BEND_TO_M; o += LIFT_STEP_M) if (onLift(distanceM + o)) return 0;
  const grade = Math.min(BEND_MAX_GRADE_PCT, Math.max(-BEND_MAX_GRADE_PCT, gradePct));
  // La pente la plus forte d'un `smoothstep` vaut 1,5 fois sa moyenne : 1,2 donne une rampe proche de la pente voulue.
  return ((BEND_GAIN * grade) / 100) * ((BEND_TO_M - BEND_FROM_M) / 1.2);
}

export function bendStep(currentM: number, targetM: number, dtS: number): number {
  return currentM + (targetM - currentM) * (1 - Math.exp(-dtS * BEND_RATE));
}

/** Hauteur ajoutée à la profondeur `depthM` devant la caméra, quand la hauteur pleine vaut `riseM`. */
export function bendAt(depthM: number, riseM: number): number {
  return smoothstep(BEND_FROM_M, BEND_TO_M, depthM) * riseM;
}

const riseOf = (camera: THREE.Camera): number => (camera.userData.bendRiseM as number | undefined) ?? 0;

/** Ce que dessine cette caméra se cabre de `riseM` ; 0 (ou jamais réglé) : image fidèle. */
export function setBend(camera: THREE.Camera, riseM: number): void {
  camera.userData.bendRiseM = riseM;
}

/** La même déformation pour ce que le processeur projette (noms, meneur), sur un point du repère de la caméra. */
export function bendView(v: THREE.Vector3, camera: THREE.Camera): THREE.Vector3 {
  v.y += bendAt(-v.z, riseOf(camera));
  return v;
}

/**
 * Branche la déformation sur la projection de tous les matériaux à nœuds : ceux du monde se créent au fil de la route,
 * il n'y a pas de liste à tenir. La hauteur est lue sur la caméra de chaque rendu. Les matériaux qui écrivent leur propre
 * `vertexNode` (neige, ciel des cabines) n'en sont pas affectés.
 */
export function installRoadBend(): void {
  const rise = uniform(0)
    .setGroup(renderGroup)
    .onRenderUpdate(({ camera }) => (camera ? riseOf(camera) : 0));
  const lifted = positionView.y.add(smoothstepNode(BEND_FROM_M, BEND_TO_M, positionView.z.negate()).mul(rise));
  const projected = cameraProjectionMatrix.mul(vec4(positionView.x, lifted, positionView.z, 1));
  const material = THREE.NodeMaterial.prototype as unknown as { setupModelViewProjection: () => unknown };
  material.setupModelViewProjection = () => projected;
}
