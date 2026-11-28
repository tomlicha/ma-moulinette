import type * as THREE from 'three/webgpu';
import { abs, cameraViewMatrix, color, dot, length, positionView, float, floor, fract, fwidth, hash, mix, mx_noise_float, mx_noise_vec3, normalFlat, normalize, normalViewGeometry, positionWorld, smoothstep, step, time, vec3, vec4 } from 'three/tsl';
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

/**
 * Modelé des prés et des versants, dessiné au pixel : des bosses et des creux de 170, 45 et 12 m qui inclinent la
 * normale (la lumière s'y accroche) et des tons qui changent avec eux, plus sombres et plus verts dans les creux, plus
 * clairs et plus secs sur les croupes. Le maillage, lui, ne bouge pas : la route et le cycliste restent posés sur le
 * même sol. Les plus petites bosses s'effacent au loin, avant de n'être plus qu'un grésil. `strength` de 0 à 1.
 */
export function meadowRelief(strength: Node<'float'>) {
  const p = positionWorld;
  const dist = length(positionView);
  const big = mx_noise_vec3(vec3(p.x.mul(0.006), p.y.mul(0.004), p.z.mul(0.006)));
  const mid = mx_noise_vec3(p.mul(0.022).add(11.3)).mul(smoothstep(3500, 1500, dist));
  const small = mx_noise_vec3(p.mul(0.08).add(-7.1)).mul(smoothstep(500, 150, dist));
  const tilt = big.mul(0.42).add(mid.mul(0.26)).add(small.mul(0.1)).mul(strength);
  const normal = normalize(normalViewGeometry.add(cameraViewMatrix.mul(vec4(tilt.x, 0, tilt.z, 0)).xyz));
  // Creux et croupes : grandes plaques d'abord, puis d'autres plus serrées.
  const swell = mx_noise_float(vec3(p.x.mul(0.0045), p.y.mul(0.003), p.z.mul(0.0045)).add(3.7)).mul(0.7)
    .add(mx_noise_float(p.mul(0.018).add(5.9)).mul(0.3).mul(smoothstep(3500, 1500, dist)));
  const shade = float(1).add(swell.mul(0.16).mul(strength));
  const dry = smoothstep(0.05, 0.45, swell).mul(0.45).mul(strength);
  return { normal, shade, dry };
}

/** Hauteur d'un banc de roche dans une paroi, en m. */
const STRATUM_M = 7;

/**
 * Roche des parois d'une vraie montagne, dessinée au pixel : `mask` (0 à 1) dit où elle affleure, d'après la pente
 * lissée du sol (plus raide que `threshold`, composante verticale de la normale) et une lisière irrégulière, dans la
 * région réelle (`wild`, attribut des sommets) ; `color` en est la couleur. Des bancs de quelques mètres, à peu
 * près horizontaux et ondulés, chacun d'un ton (calcaire clair, gris, gris sombre), séparés par un joint sombre, et
 * plus clairs à leur sommet, éclairé par le haut. Net à toute distance, quelle que soit la taille des mailles.
 */
export function cliffRock(wild: Node<'float'>, cut: Node<'float'>, threshold: number, dark: THREE.Color, mid: THREE.Color, light: THREE.Color) {
  const p = positionWorld;
  // Pente lissée (normale interpolée entre les sommets, dans le repère de la caméra : précise, quand celui du monde, à
  // plusieurs kilomètres, la brouille), projetée sur la verticale. Un bruit décale le seuil : la lisière entre l'herbe et
  // la roche est une ligne souple et irrégulière, pas les arêtes des triangles.
  const up = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
  const ny = abs(dot(normalize(normalViewGeometry), up));
  // Le dessin de la lisière grossit avec la distance : de près des festons de 5 et 20 m ; au loin, ceux-là ne feraient
  // plus qu'un semis de confettis verts et gris, ils s'effacent derrière de grandes indentations de 70 m.
  const dist = length(positionView);
  const edge = mx_noise_float(p.mul(0.014)).mul(0.04)
    .add(mx_noise_float(p.mul(0.05)).mul(0.05).mul(smoothstep(1400, 500, dist)))
    .add(mx_noise_float(p.mul(0.2)).mul(0.02).mul(smoothstep(700, 250, dist)));
  const slope = ny.add(edge);
  // Lisière nette de près ; au loin, fondue sur un pixel ou deux au lieu d'un escalier.
  const soft = fwidth(slope).mul(0.75).max(0.002);
  // Un mur entre deux branches de lacet (`cut`, attribut des sommets) tient souvent dans une seule maille : ses sommets
  // sont à plat, la pente lissée n'y voit rien. Là, c'est la facette qui décide, dès 50° : le mur est de roche franche.
  // Seulement les triangles dont les trois sommets en sont : sinon, un voile de roche à demi transparent.
  // Ailleurs, seule une paroi de plus de 70° est décidée ainsi : la lisière des versants reste souple.
  const flat = abs(dot(normalFlat, up));
  const wall = smoothstep(0.36, 0.32, flat).max(step(0.999, cut).mul(smoothstep(0.66, 0.62, flat)));
  const mask = wild.mul(smoothstep(soft.add(threshold), soft.negate().add(threshold), slope).max(wall));
  const warp = mx_noise_float(vec3(p.x.mul(0.012), p.z.mul(0.012), 1.7)).mul(6).add(mx_noise_float(p.mul(0.05)).mul(1.2));
  const y = p.y.add(warp);
  // Les bancs de 7 m, de près. Quand ils deviennent plus fins que trois pixels, ils laisseraient un zébrage gris et
  // blanc : ils cèdent la place à des bancs quatre fois plus épais et plus doux, qui eux-mêmes se fondent, au très
  // loin, dans le ton moyen de la paroi. La finesse se mesure à l'écran (`fwidth`), pas à la distance.
  const band = y.div(STRATUM_M);
  const f = fract(band);
  const fine = strata(band, mid, dark, light, 1);
  const thick = y.div(STRATUM_M * 4);
  const coarse = strata(thick, mid, dark, light, 0.6);
  const mean = mix(mix(color(mid), color(light), 0.2), color(dark), 0.08);
  const toCoarse = smoothstep(0.12, 0.35, fwidth(band));
  const toMean = smoothstep(0.12, 0.35, fwidth(thick));
  const banded = mix(mix(fine, coarse, toCoarse), mean, toMean);
  // Haut de chaque banc éclairé, joint sombre dessous : seulement tant que le banc se voit.
  const shaded = banded.mul(mix(f.mul(0.12).add(0.92), float(0.98), toCoarse));
  const joint = mix(shaded, color(dark), smoothstep(0.06, 0.0, f).mul(0.7).mul(smoothstep(0.08, 0.02, fwidth(band))));
  // Grandes taches plus sombres : de l'eau qui ruisselle, de la roche plus nue.
  const stain = smoothstep(0.1, 0.5, mx_noise_float(vec3(p.x.mul(0.02), p.y.mul(0.01), p.z.mul(0.02)))).mul(0.15);
  // Autour d'une paroi, l'herbe s'assombrit et grisaille en quelques mètres : la roche sort du versant au lieu d'y être
  // posée comme un autocollant.
  const halo = wild.mul(smoothstep(float(threshold + 0.09), float(threshold), slope)).mul(float(1).sub(mask));
  return { mask, halo, color: joint.mul(float(1).sub(stain)) };
}

/**
 * Ton d'un banc de roche : un tirage par banc (calcaire clair, gris, gris sombre), d'un contraste `contrast` (0 à 1).
 * Le passage au banc du dessus se fond sur un pixel : pas d'escalier le long des bancs.
 */
function strata(band: Node<'float'>, mid: THREE.Color, dark: THREE.Color, light: THREE.Color, contrast: number) {
  const tint = (k: Node<'float'>) => {
    const tone = hash(k.add(4096));
    const lit = mix(color(mid), color(light), smoothstep(0.66, 0.7, tone).mul(0.8 * contrast));
    return mix(lit, color(dark), smoothstep(0.2, 0.16, tone).mul(0.6 * contrast));
  };
  const k = floor(band);
  const w = fwidth(band).max(1e-4);
  return mix(tint(k), tint(k.add(1)), smoothstep(float(1).sub(w), float(1), fract(band)));
}
