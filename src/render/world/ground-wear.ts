/**
 * La matière et les défauts du sol à l'image : les tuiles peintes (`ground-paint.ts`) en textures, et les nœuds qui les
 * lisent sur la chaussée, le bas-côté, les lignes et le pré. Des lectures de texture, aucun bruit calculé au pixel
 * (`docs/performance.md`). Préparées avec le monde (`bakeGroundWear`), libérées avec la vue (`releaseGroundWear`).
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, color, float, length, mix, positionView, positionWorld, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import { drain, type Steps } from '../../shared/util/background';
import { tiledNoise } from '../core/noise-texture';
import { PALETTE } from '../core/palette';
import { asphaltGrain, cloudShade } from '../core/shade';
import { GROUND_SIZE, GROUND_TILE_M, halve, paintGround, paintRoad, ROAD_SIZE, ROAD_TILE_M } from './ground-paint';
import { ROAD_HALF } from './world-layout';

/** Teintes propres à la matière du sol : la terre nue et les petites fleurs. */
const EARTH = 0x9c7a4a;
const DAISY = 0xfff6d8;

/** 1 : ordinateur ; 0,5 : écran tactile, des tuiles deux fois plus petites. */
export type WearScale = 1 | 0.5;

interface Maps {
  scale: WearScale;
  road: THREE.DataTexture;
  ground: THREE.DataTexture;
}

let maps: Maps | undefined;

function wearTexture(data: Uint8Array<ArrayBuffer>, w: number, h: number, anisotropy: number) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; // au loin, le grain se fond au lieu de grésiller
  t.anisotropy = anisotropy; // la route se voit presque à plat
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Peint et installe les textures, par étapes ; sans effet si elles sont déjà prêtes à cette taille. */
export function* bakeGroundWear(scale: WearScale): Steps {
  if (maps?.scale === scale) return;
  let road = yield* paintRoad(2 * ROAD_HALF);
  let ground = yield* paintGround();
  if (scale === 0.5) {
    road = halve(road, ROAD_SIZE.w, ROAD_SIZE.h);
    yield;
    ground = halve(ground, GROUND_SIZE, GROUND_SIZE);
    yield;
  }
  installGroundWear(scale, road, ground);
}

/**
 * Installe des textures peintes ailleurs (le worker de `texture-bake.ts`), déjà à la taille de `scale` : mêmes octets que
 * `bakeGroundWear`, sans la peinture. Sans effet si elles sont déjà prêtes à cette taille.
 */
export function adoptGroundWear(scale: WearScale, road: Uint8Array<ArrayBuffer>, ground: Uint8Array<ArrayBuffer>): void {
  if (maps?.scale !== scale) installGroundWear(scale, road, ground);
}

function installGroundWear(scale: WearScale, road: Uint8Array<ArrayBuffer>, ground: Uint8Array<ArrayBuffer>): void {
  releaseGroundWear();
  const anisotropy = scale === 1 ? 8 : 4;
  maps = {
    scale,
    road: wearTexture(road, ROAD_SIZE.w * scale, ROAD_SIZE.h * scale, anisotropy),
    ground: wearTexture(ground, GROUND_SIZE * scale, GROUND_SIZE * scale, anisotropy),
  };
}

export function releaseGroundWear() {
  maps?.road.dispose();
  maps?.ground.dispose();
  maps = undefined;
}

/** Les textures prêtes ; peintes d'un coup si personne ne les a préparées (tests, aperçus). */
function ready(): Maps {
  if (!maps) drain(bakeGroundWear(1));
  return maps!;
}
export const roadWearMap = () => ready().road;
export const groundWearMap = () => ready().ground;

/**
 * La part de pré d'un sommet du sol, de 0 à 1 : ni terre, ni fleurs, ni trèfle sur la roche, la rocaille, un trottoir,
 * une grève ou le fond d'un lac.
 */
export function turfShare({ rock, scree, urban, shore }: { rock: number; scree: number; urban: number; shore: number }): number {
  return (1 - rock) * (1 - scree) * (1 - urban) * (1 - shore);
}

/**
 * L'attribut `roadUv` des quatre sommets d'un tronçon de bande, de `s0` à `s1` le long de la route : écart à l'axe,
 * distance ramenée dans une période de la bande (sur 90 km, la distance entière ferait trembler la texture), et 1 là où
 * le bas-côté est de sable.
 */
export function roadCoords(latA: number, latB: number, s0: number, s1: number, sandy: boolean): number[] {
  const base = Math.floor(s0 / ROAD_TILE_M) * ROAD_TILE_M;
  const k = sandy ? 1 : 0;
  return [latA, s0 - base, k, latB, s0 - base, k, latA, s1 - base, k, latB, s1 - base, k];
}

/** Grain des gravillons lu à plat sur le monde, centré sur 0, à l'échelle `periodM` en travers. */
const gravel = (periodM: THREE.Vector2) => texture(roadWearMap(), positionWorld.xz.div(vec2(periodM.x, periodM.y))).r.sub(0.502);

/**
 * La chaussée d'un tronçon : grain, traces de roues, rustines, fissures, et le sable qui mord sur les bords. Lit
 * l'attribut `roadUv` de ses sommets : écart à l'axe (m), distance le long de la route (m, ramenée dans une période),
 * et 1 là où le bas-côté est de sable.
 */
export function asphaltWear() {
  const road = attribute('roadUv', 'vec3');
  const paint = texture(roadWearMap(), vec2(road.x.add(ROAD_HALF).div(2 * ROAD_HALF), road.y.div(ROAD_TILE_M)));
  // La même bande revient tous les 28 m : un bruit plus large en efface ou en accentue les défauts.
  const strength = smoothstep(-0.25, 0.3, tiledNoise(positionWorld.xz.mul(0.05).add(7.7)).y).mul(0.75).add(0.45);
  const grain = float(1).add(paint.r.sub(0.502).mul(0.36));
  const defects = float(1).add(paint.g.sub(0.502).mul(1.5).mul(strength));
  const bite = paint.b.mul(step(abs(road.x), float(ROAD_HALF + 0.01))).mul(road.z);
  return mix(color(PALETTE.road).mul(asphaltGrain()).mul(grain).mul(defects), color(PALETTE.sand).mul(grain), bite).mul(cloudShade());
}

/** La chaussée d'un carrefour ou d'une placette, sans coordonnées de route : le seul grain. */
export function asphaltPatch() {
  const grain = float(1).add(gravel(new THREE.Vector2(2 * ROAD_HALF, ROAD_TILE_M)).mul(0.36));
  return color(PALETTE.road).mul(asphaltGrain()).mul(grain).mul(cloudShade());
}

/** Un bas-côté (sable, trottoir, gravier, terre) : sa couleur, à peine grenue. */
export function grained(tone: THREE.Color) {
  const trodden = tiledNoise(positionWorld.xz.mul(0.35)).x;
  return color(tone).mul(float(1).add(gravel(new THREE.Vector2(3.1, 3.1)).mul(0.16)).add(trodden.mul(0.05))).mul(cloudShade());
}

/** La peinture d'une ligne, à peine usée : le bitume transparaît par endroits. */
export function paintedLine(paint: THREE.Color) {
  const chips = gravel(new THREE.Vector2(2.7, 9.1));
  const faded = smoothstep(0.05, 0.45, tiledNoise(positionWorld.xz.mul(0.9).add(2.2)).z).mul(0.18);
  return mix(color(paint), color(PALETTE.road), faded).mul(float(1).add(chips.mul(0.17)));
}

/**
 * La neige tassée du pré en hiver, lue dans la même tuile : un grain léger (`grain`, relatif), et la part de neige que
 * le sol garde (`cover`) : de rares touffes d'herbe sèche la percent.
 */
export function snowTexture(): { grain: Node<'float'>; cover: Node<'float'> } {
  const g = texture(groundWearMap(), positionWorld.xz.div(GROUND_TILE_M));
  return {
    grain: g.r.sub(0.502).mul(0.12) as unknown as Node<'float'>,
    cover: float(1).sub(smoothstep(0.82, 0.95, g.b).mul(0.75)) as unknown as Node<'float'>,
  };
}

/**
 * La matière du pré sur sa couleur `meadow` : brins, herbe jaunie, terre nue, trèfle et petites fleurs. `turf` : la part
 * de pré du sommet (`turfShare`) ; ailleurs ne reste qu'un léger grain.
 */
export function meadowWear(meadow: Node<'vec3'>, turf: Node<'float'>): Node<'vec3'> {
  const g = texture(groundWearMap(), positionWorld.xz.div(GROUND_TILE_M));
  // Un bruit large montre ou cache les taches de la tuile, qui revient tous les 12 m.
  const n = tiledNoise(positionWorld.xz.mul(0.07).add(31.7));
  const dist = length(positionView);
  const blades = g.r.sub(0.502);
  const grain = blades.mul(0.85).mul(turf.mul(0.7).add(0.3));
  const grass = meadow.mul(float(1).add(grain));
  const dried = mix(grass, color(PALETTE.grassDry).mul(float(1).add(grain)), g.b.mul(smoothstep(-0.2, 0.25, n.y)).mul(0.8).mul(turf));
  const earthShare = g.g.mul(smoothstep(-0.2, 0.25, n.x)).mul(smoothstep(160, 30, dist).mul(0.6).add(0.4)).mul(0.7).mul(turf);
  const worn = mix(dried, color(EARTH).mul(float(1).add(blades.mul(0.9))), earthShare);
  const clover = smoothstep(0.75, 0.55, g.a).mul(smoothstep(0.15, 0.3, g.a)).mul(turf);
  const daisy = smoothstep(0.2, 0.05, g.a).mul(smoothstep(-0.1, 0.2, n.z)).mul(smoothstep(90, 25, dist)).mul(turf);
  return mix(mix(worn, worn.mul(vec3(0.72, 0.84, 0.92)), clover), color(DAISY), daisy) as unknown as Node<'vec3'>;
}
