import type * as THREE from 'three/webgpu';
import { abs, cameraViewMatrix, color, dot, Fn, If, length, positionView, float, floor, fract, fwidth, hash, mix, mx_noise_float, mx_noise_vec3, normalFlat, normalize, normalViewGeometry, positionWorld, smoothstep, time, vec2, vec3, vec4 } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import { cubeNoise, tiledNoise } from './noise-texture';
import { perlin, perlinVec3 } from './perlin';

/**
 * Ombres de nuages : de grandes taches qui glissent lentement sur le pays. Un facteur entre `CLOUD_SHADE` (à l'ombre) et
 * 1 (au soleil), à multiplier dans la couleur du sol et de la route. Purement décoratif : il ne suit pas les nuages
 * dessinés, mais il fait vivre les grands versants.
 */
const CLOUD_SHADE = 0.8;

export function cloudShade() {
  const p = positionWorld.xz.mul(0.0012);
  const n = tiledNoise(vec2(p.x.add(time.mul(0.006)), p.y.add(time.mul(0.0035)))).w;
  return mix(float(CLOUD_SHADE), float(1), smoothstep(-0.25, 0.15, n));
}

/** Grain de l'asphalte : des plaques larges et un grain fin, quelques pour cent autour de 1. */
export function asphaltGrain() {
  const fine = tiledNoise(positionWorld.xz.mul(1.3).add(17.3)).w;
  const wide = tiledNoise(positionWorld.xz.mul(0.11).add(3.5)).x;
  return float(1).add(fine.mul(0.035)).add(wide.mul(0.05));
}

/** Grand modelé des prés : bosses de 170 m (inclinaison de la normale) et plaques de 220 m (creux et croupes). */
const BIG_TILT = { xz: 0.006, y: 0.004, weight: 0.42 };
const BIG_SWELL = { xz: 0.0045, y: 0.003, offset: 3.7, weight: 0.7 };

const bigOut: [number, number, number] = [0, 0, 0];

/**
 * Le grand modelé des prés en (x, y, z), calculé une fois par sommet : il varie bien plus lentement que les mailles du
 * sol (4 et 16 m), l'interpoler entre les sommets donne la même image qu'au pixel pour bien moins de calcul. Écrit dans
 * `out` à partir de `k` : inclinaison en x, en z, creux et croupes, puis 1 (« calculé ») ; voir `meadowRelief`.
 */
export function meadowBase(x: number, y: number, z: number, out: Float32Array, k: number) {
  perlinVec3(x * BIG_TILT.xz, y * BIG_TILT.y, z * BIG_TILT.xz, bigOut);
  out[k] = bigOut[0] * BIG_TILT.weight;
  out[k + 1] = bigOut[2] * BIG_TILT.weight;
  out[k + 2] = perlin(x * BIG_SWELL.xz + BIG_SWELL.offset, y * BIG_SWELL.y + BIG_SWELL.offset, z * BIG_SWELL.xz + BIG_SWELL.offset) * BIG_SWELL.weight;
  out[k + 3] = 1;
}

/**
 * Modelé des prés et des versants, dessiné au pixel : des bosses et des creux de 170, 45 et 12 m qui inclinent la
 * normale (la lumière s'y accroche) et des tons qui changent avec eux, plus sombres et plus verts dans les creux, plus
 * clairs et plus secs sur les croupes. Le maillage, lui, ne bouge pas : la route et le cycliste restent posés sur le
 * même sol. Les plus petites bosses s'effacent au loin, avant de n'être plus qu'un grésil. `strength` de 0 à 1.
 *
 * `base` : le grand modelé calculé aux sommets (`meadowBase`), ou 0 en `w` là où il ne l'est pas (relief lointain, aux
 * mailles de 96 m trop larges) : il est alors calculé ici. Les bosses de 45 et 12 m viennent de la texture de bruit
 * (`bakeNoise` doit avoir tourné).
 */
export function meadowRelief(strength: Node<'float'>, base: Node<'vec4'>) {
  const p = positionWorld;
  const dist = length(positionView);
  // Bosses de 45 m ; leur troisième composante, indépendante des deux autres, donne des creux et croupes plus serrés.
  // Lues dans la texture de bruit hors de toute branche (voir `tiledNoise`) ; la distance les éteint.
  const mid = tiledNoise(p.xz.mul(0.022).add(11.3)).xyz.mul(smoothstep(3500, 1500, dist));
  const small = tiledNoise(p.xz.mul(0.08).add(-7.1)).xyz.mul(smoothstep(500, 150, dist).mul(0.1));
  // x, y : inclinaison de la normale en x et en z ; z : creux et croupes.
  const relief = Fn(() => {
    const r = vec3(base.xyz).toVar();
    If(base.w.lessThan(0.5), () => {
      const big = mx_noise_vec3(vec3(p.x.mul(BIG_TILT.xz), p.y.mul(BIG_TILT.y), p.z.mul(BIG_TILT.xz)));
      const swell = mx_noise_float(vec3(p.x.mul(BIG_SWELL.xz), p.y.mul(BIG_SWELL.y), p.z.mul(BIG_SWELL.xz)).add(BIG_SWELL.offset));
      r.assign(vec3(big.x.mul(BIG_TILT.weight), big.z.mul(BIG_TILT.weight), swell.mul(BIG_SWELL.weight)));
    });
    return r;
  })()
    .add(vec3(mid.x.mul(0.26), mid.z.mul(0.26), mid.y.mul(0.3)))
    .add(vec3(small.x, small.z, 0))
    .toVar();
  const tilt = relief.xy.mul(strength);
  const normal = normalize(normalViewGeometry.add(cameraViewMatrix.mul(vec4(tilt.x, 0, tilt.y, 0)).xyz));
  const swell = relief.z;
  const shade = float(1).add(swell.mul(0.16).mul(strength));
  const dry = smoothstep(0.05, 0.45, swell).mul(0.45).mul(strength);
  return { normal, shade, dry };
}

/** Le relief passe du lisse aux facettes entre ces deux distances à la caméra, en m. */
export const FACET_FADE_M = { from: 250, to: 700 } as const;
/**
 * Accentuation des facettes : l'écart de chaque face à la normale lisse est multiplié d'autant. Sur des pentes douces,
 * des faces voisines sont presque parallèles et prendraient le même ton ; ainsi elles se détachent comme celles des arbres.
 */
export const FACET_ACCENT = 3;

/**
 * Normale du relief vue de loin : lisse près du cycliste (le bas-côté ne grésille pas), à facettes au-delà, comme la
 * chaîne de l'horizon et les arbres. Le fondu évite un saut de style à une distance donnée.
 */
export function distantFacets(near: Node<'vec3'>) {
  const facet = normalize(normalFlat.add(normalFlat.sub(normalViewGeometry).mul(FACET_ACCENT - 1)));
  return normalize(mix(near, facet, smoothstep(FACET_FADE_M.from, FACET_FADE_M.to, length(positionView))));
}

/** Hauteur d'un banc de roche dans une paroi, en m. */
const STRATUM_M = 7;

/** Lisière de la roche : ce que ses bruits (festons de 70, 20 et 5 m) déplacent au plus le seuil de pente. */
const ROCK_EDGE = { far: 0.04, mid: 0.05, near: 0.02 };
/** Éboulis et ombre dans l'herbe : jusqu'à cet écart de pente au-dessus du seuil. */
const ROCK_HALO_NY = 0.09;
/** Marge pour le fondu d'un pixel ou deux de la lisière, au loin. */
const ROCK_SOFT_NY = 0.03;
/** Marque de paroi (`wallVertices`) sous laquelle son bruit, de 0,3 au plus, ne l'amène jamais au seuil. */
export const WALL_MARK_MIN = 0.18;

/**
 * Pente (composante verticale de la normale) à partir de laquelle `cliffGround` ne montre ni roche ni éboulis, quels que
 * soient ses bruits : un sol partout plus plat, sans marque de paroi, y rend exactement le pré. Le terrain le dessine
 * alors sans ce calcul (`groupByRock`).
 */
export function rockFreeNy(threshold: number): number {
  return threshold + ROCK_HALO_NY + ROCK_EDGE.far + ROCK_EDGE.mid + ROCK_EDGE.near + ROCK_SOFT_NY;
}

/** Couleurs de la roche et de l'éboulis à son pied. */
export interface RockColors {
  dark: THREE.Color;
  mid: THREE.Color;
  light: THREE.Color;
  scree: THREE.Color;
}

/**
 * Le sol sous la roche des vraies montagnes : `grass` (la couleur du pré), avec la roche des parois par-dessus et, à
 * leur pied, l'herbe assombrie d'éboulis (voir `cliffRock`). Renvoie la couleur, et en `w` la part de roche (0 à 1).
 * Hors d'une région réelle (`wild` nul), rien de la roche n'est calculé : le pré, tel quel.
 */
export function cliffGround(grass: Node<'vec3'>, wild: Node<'float'>, wallVertex: Node<'float'>, threshold: number, colors: RockColors) {
  return Fn(() => {
    const out = vec4(grass, 0).toVar();
    If(wild.greaterThan(0), () => {
      const rock = cliffRock(wild, wallVertex, threshold, colors.dark, colors.mid, colors.light);
      // Au pied et au bord de la paroi, un peu d'éboulis et d'ombre dans l'herbe (`halo`).
      const g = mix(grass, color(colors.scree), rock.halo.mul(0.4)).mul(float(1).sub(rock.halo.mul(0.18)));
      out.assign(vec4(mix(g, rock.color, rock.mask), rock.mask));
    });
    return out;
  })().toVar();
}

/**
 * Roche des parois d'une vraie montagne, dessinée au pixel : `mask` (0 à 1) dit où elle affleure, d'après la pente
 * lissée du sol (plus raide que `threshold`, composante verticale de la normale) et une lisière irrégulière, dans la
 * région réelle (`wild`, attribut des sommets) ; `color` en est la couleur. Des bancs de quelques mètres, à peu
 * près horizontaux et ondulés, chacun d'un ton (calcaire clair, gris, gris sombre), séparés par un joint sombre, et
 * plus clairs à leur sommet, éclairé par le haut. Net à toute distance, quelle que soit la taille des mailles.
 * À appeler dans un `Fn` (elle saute les bruits que la distance éteint).
 */
function cliffRock(wild: Node<'float'>, wallVertex: Node<'float'>, threshold: number, dark: THREE.Color, mid: THREE.Color, light: THREE.Color) {
  const p = positionWorld;
  // Pente lissée (normale interpolée entre les sommets, dans le repère de la caméra : précise, quand celui du monde, à
  // plusieurs kilomètres, la brouille), projetée sur la verticale. Un bruit décale le seuil : la lisière entre l'herbe et
  // la roche est une ligne souple et irrégulière, pas les arêtes des triangles.
  const up = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
  const ny = abs(dot(normalize(normalViewGeometry), up));
  // Le dessin de la lisière grossit avec la distance : de près des festons de 5 et 20 m ; au loin, ceux-là ne feraient
  // plus qu'un semis de confettis verts et gris, ils s'effacent derrière de grandes indentations de 70 m.
  const dist = length(positionView);
  // Les bruits viennent du cube précalculé (`cubeNoise`), lus hors de toute branche : la distance éteint les plus fins.
  const edge = cubeNoise(p.mul(0.014)).mul(ROCK_EDGE.far)
    .add(cubeNoise(p.mul(0.05), 5.3).mul(ROCK_EDGE.mid).mul(smoothstep(1400, 500, dist)))
    .add(cubeNoise(p.mul(0.2), 9.1).mul(ROCK_EDGE.near).mul(smoothstep(700, 250, dist)));
  const slope = ny.add(edge);
  // Lisière nette de près ; au loin, fondue sur un pixel ou deux au lieu d'un escalier.
  const soft = fwidth(slope).mul(0.75).max(0.002);
  // Une paroi (un mur entre deux branches de lacet tient souvent dans une seule maille : ses sommets sont à plat, la
  // pente lissée n'y voit rien) est marquée sur les sommets de ses facettes (`wallVertices`). Interpolée, la marque vaut
  // 1 sur toute facette de paroi et descend dans les triangles voisins : coupée à mi-chemin, avec un bruit, elle donne
  // une lisière souple au pied du mur, jamais le long des arêtes des triangles.
  // Le bruit déplace la marque de 0,3 au plus : loin d'une paroi (marque sous `WALL_MARK_MIN`), il ne changerait rien.
  const wobble = cubeNoise(p.mul(0.13), 2.7).mul(0.22).add(cubeNoise(p.mul(0.45), 7.9).mul(0.08));
  const wall = wallVertex.greaterThan(WALL_MARK_MIN).select(smoothstep(0.495, 0.505, wallVertex.add(wobble)), float(0));
  const mask = wild.mul(smoothstep(soft.add(threshold), soft.negate().add(threshold), slope).max(wall));
  const warp = cubeNoise(vec3(p.x.mul(0.012), p.z.mul(0.012), 1.7), 3.1).mul(6).add(cubeNoise(p.mul(0.05), 11.3).mul(1.2));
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
  const stain = smoothstep(0.1, 0.5, cubeNoise(vec3(p.x.mul(0.02), p.y.mul(0.01), p.z.mul(0.02)), 6.7)).mul(0.15);
  // Autour d'une paroi, l'herbe s'assombrit et grisaille en quelques mètres : la roche sort du versant au lieu d'y être
  // posée comme un autocollant.
  const halo = wild.mul(smoothstep(float(threshold + ROCK_HALO_NY), float(threshold), slope)).mul(float(1).sub(mask));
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
