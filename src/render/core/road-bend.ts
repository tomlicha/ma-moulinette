import * as THREE from 'three/webgpu';
import { cameraProjectionMatrix, positionView, renderGroup, uniform, vec4 } from 'three/tsl';

/**
 * La route qui se cabre : à la projection seulement, ce qui est loin devant est relevé en côte et abaissé en descente.
 * Vue de dos, par une caméra qui suit la route, une côte ressemble à du plat ; ainsi elle se dresse devant le cycliste.
 * Ni le parcours, ni la physique, ni la caméra ne changent, et les ombres non plus (leurs caméras n'ont pas le réglage).
 * (docs/superpowers/specs/2026-12-24-route-qui-se-cabre-design.md)
 */

/** Pente ajoutée à l'image, en multiple de la pente annoncée. */
export const BEND_GAIN = 2;
/**
 * Profil de la pente ajoutée selon la profondeur devant la caméra, en m : nulle jusqu'à `FROM`, elle s'établit jusqu'à
 * `KNEE`, reste la même jusqu'à `CREST`, puis s'efface jusqu'à `TO`. Une pente droite, et non une rampe courte suivie de
 * plat : celle-là faisait une bosse (en descente, un creux) que la route traversait en ondulant sous le coureur.
 */
export const BEND_FROM_M = 7;
export const BEND_KNEE_M = 60;
export const BEND_CREST_M = 200;
export const BEND_TO_M = 300;
/** Au-delà, la route ne se cabre pas davantage. */
export const BEND_MAX_GRADE_PCT = 12;
/** Raideur avec laquelle la déformation rejoint sa cible, en 1/s. */
const BEND_RATE = 0.5;
/** La pente ajoutée ne change pas plus vite que cela, par seconde : plus vite, on voit la route pomper. */
export const BEND_MAX_SLOPE_RATE = 0.012;
/** La pente lue pour la route : de `BEHIND` derrière le cycliste à `AHEAD` devant, pour ne pas suivre chaque bosse. */
export const BEND_GRADE_BEHIND_M = 50;
export const BEND_GRADE_AHEAD_M = 200;
/** Marge derrière le cycliste, portée devant et pas d'échantillonnage pour chercher une cabine, en m. */
const LIFT_BEHIND_M = 30;
const LIFT_AHEAD_M = 200;
const LIFT_STEP_M = 10;

/** Longueurs des raccords au pied et au sommet de la pente ajoutée. */
const EASE_IN_M = BEND_KNEE_M - BEND_FROM_M;
const EASE_OUT_M = BEND_TO_M - BEND_CREST_M;
/** Hauteur pleine, par unité de pente ajoutée, en m. */
const RUN_M = EASE_IN_M / 2 + (BEND_CREST_M - BEND_KNEE_M) + EASE_OUT_M / 2;

/** Hauteur à ajouter loin devant (m) au cycliste en `distanceM` : nulle dans une cabine et à son approche. */
export function bendTarget(gradePct: number, distanceM: number, onLift: (distanceM: number) => boolean): number {
  for (let o = -LIFT_BEHIND_M; o <= LIFT_AHEAD_M; o += LIFT_STEP_M) if (onLift(distanceM + o)) return 0;
  const grade = Math.min(BEND_MAX_GRADE_PCT, Math.max(-BEND_MAX_GRADE_PCT, gradePct));
  return ((BEND_GAIN * grade) / 100) * RUN_M;
}

export function bendStep(currentM: number, targetM: number, dtS: number): number {
  const max = BEND_MAX_SLOPE_RATE * RUN_M * dtS;
  return currentM + Math.min(max, Math.max(-max, (targetM - currentM) * (1 - Math.exp(-dtS * BEND_RATE))));
}

const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));

/** Hauteur ajoutée à la profondeur `depthM` devant la caméra, quand la hauteur pleine vaut `riseM`. */
export function bendAt(depthM: number, riseM: number): number {
  const foot = clamp(depthM - BEND_FROM_M, EASE_IN_M);
  const straight = clamp(depthM - BEND_KNEE_M, BEND_CREST_M - BEND_KNEE_M);
  const top = clamp(depthM - BEND_CREST_M, EASE_OUT_M);
  return ((foot * foot) / (2 * EASE_IN_M) + straight + top - (top * top) / (2 * EASE_OUT_M)) * (riseM / RUN_M);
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
  // Le même profil que `bendAt`, pour la carte graphique.
  const depth = positionView.z.negate();
  const foot = depth.sub(BEND_FROM_M).clamp(0, EASE_IN_M);
  const straight = depth.sub(BEND_KNEE_M).clamp(0, BEND_CREST_M - BEND_KNEE_M);
  const top = depth.sub(BEND_CREST_M).clamp(0, EASE_OUT_M);
  const run = foot.mul(foot).div(2 * EASE_IN_M).add(straight).add(top).sub(top.mul(top).div(2 * EASE_OUT_M));
  const lifted = positionView.y.add(run.mul(rise.div(RUN_M)));
  const projected = cameraProjectionMatrix.mul(vec4(positionView.x, lifted, positionView.z, 1));
  const material = THREE.NodeMaterial.prototype as unknown as { setupModelViewProjection: () => unknown };
  material.setupModelViewProjection = () => projected;
}
