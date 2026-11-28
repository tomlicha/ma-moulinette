import type * as THREE from 'three/webgpu';
import { abs, cameraViewMatrix, color, dot, length, positionView, float, floor, fract, hash, mix, mx_noise_float, normalFlat, normalize, normalViewGeometry, positionWorld, smoothstep, step, time, vec3, vec4 } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';

/**
 * Ombres de nuages : de grandes taches qui glissent lentement sur le pays. Un facteur entre `CLOUD_SHADE` (à l'ombre) et
 * 1 (au soleil), à multiplier dans la couleur du sol et de la route. Purement décoratif : il ne suit pas les nuages
 * dessinés, mais il fait vivre les grands versants.
 */
const CLOUD_SHADE = 0.8;

export function cloudShade() {
  const p = positionWorld.xz.mul(0.0012);
  const n = mx_noise_float(vec3(p.x.add(time.mul(0.006)), p.y.add(time.mul(0.0035)), 0.5));
  return mix(float(CLOUD_SHADE), float(1), smoothstep(-0.25, 0.15, n));
}

/** Grain de l'asphalte : des plaques larges et un grain fin, quelques pour cent autour de 1. */
export function asphaltGrain() {
  const fine = mx_noise_float(vec3(positionWorld.x.mul(1.3), positionWorld.z.mul(1.3), 0.5));
  const wide = mx_noise_float(vec3(positionWorld.x.mul(0.11), positionWorld.z.mul(0.11), 3.5));
  return float(1).add(fine.mul(0.035)).add(wide.mul(0.05));
}

/** Hauteur d'un banc de roche dans une paroi, en m. */
const STRATUM_M = 7;

/**
 * Roche des parois d'une vraie montagne, dessinée au pixel : `mask` (0 à 1) dit où elle affleure, d'après la pente
 * lissée du sol et une lisière irrégulière, dans la région réelle (`wild`, attribut des sommets) ; `color` en est la couleur. Des bancs de quelques mètres, à peu
 * près horizontaux et ondulés, chacun d'un ton (calcaire clair, gris, gris sombre), séparés par un joint sombre, et
 * plus clairs à leur sommet, éclairé par le haut. Net à toute distance, quelle que soit la taille des mailles.
 */
export function cliffRock(wild: Node<'float'>, cut: Node<'float'>, dark: THREE.Color, mid: THREE.Color, light: THREE.Color) {
  const p = positionWorld;
  // Pente lissée (normale interpolée entre les sommets, dans le repère de la caméra : précise, quand celui du monde, à
  // plusieurs kilomètres, la brouille), projetée sur la verticale. Un bruit décale le seuil : la lisière entre l'herbe et
  // la roche est une ligne souple et irrégulière, pas les arêtes des triangles.
  const up = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
  const ny = abs(dot(normalize(normalViewGeometry), up));
  const edge = mx_noise_float(p.mul(0.05)).mul(0.06).add(mx_noise_float(p.mul(0.2)).mul(0.02));
  // Un mur entre deux branches de lacet (`cut`, attribut des sommets) tient souvent dans une seule maille : ses sommets
  // sont à plat, la pente lissée n'y voit rien. Là, c'est la facette qui décide, dès 50° : le mur est de roche franche.
  // Seulement les triangles dont les trois sommets en sont : sinon, un voile de roche à demi transparent.
  // Ailleurs, seule une paroi de plus de 70° est décidée ainsi : la lisière des versants reste souple.
  const flat = abs(dot(normalFlat, up));
  const wall = smoothstep(0.36, 0.32, flat).max(step(0.999, cut).mul(smoothstep(0.66, 0.62, flat)));
  const mask = wild.mul(smoothstep(0.667, 0.663, ny.add(edge)).max(wall));
  const warp = mx_noise_float(vec3(p.x.mul(0.012), p.z.mul(0.012), 1.7)).mul(6).add(mx_noise_float(p.mul(0.05)).mul(1.2));
  const band = p.y.add(warp).div(STRATUM_M);
  const f = fract(band);
  const tone = hash(floor(band).add(4096));
  const banded = mix(mix(color(mid), color(light), smoothstep(0.66, 0.7, tone).mul(0.8)), color(dark), smoothstep(0.2, 0.16, tone).mul(0.6));
  const shaded = banded.mul(f.mul(0.12).add(0.92));
  // Joints marqués de près, effacés au loin : à 500 m ils ne feraient plus qu'un zébrage.
  const near = smoothstep(500, 120, length(positionView));
  const joint = mix(shaded, color(dark), smoothstep(0.06, 0.0, f).mul(0.7).mul(near));
  // Grandes taches plus sombres : de l'eau qui ruisselle, de la roche plus nue.
  const stain = smoothstep(0.1, 0.5, mx_noise_float(vec3(p.x.mul(0.02), p.y.mul(0.01), p.z.mul(0.02)))).mul(0.15);
  return { mask, color: joint.mul(float(1).sub(stain)) };
}
