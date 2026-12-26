import { GroundedInstances } from './grounded-instances';
import { NearbyInstances } from './nearby-instances';
import * as THREE from 'three/webgpu';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { keepNearShadowSharp, setSunShadowLevel } from '../core/sun-shadow';
import type { ShadowLevel } from '../core/shadow-relief';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type Node from 'three/src/nodes/core/Node.js';
import { attribute, cameraPosition, color, dot, exp, float, floor, fract, mix, normalWorld, normalize, positionLocal, positionWorld, pow, sin, smoothstep as tslSmoothstep, time, transformNormalToView, vec3 } from 'three/tsl';
import type { Edge } from '../../domain/course/network';
import { createTones, DAY, blendAmbiance, COSMIC, type Ambiance, type Mood, type Tones } from '../core/ambiance';
import type { RiderAssets } from '../core/assets';
import { drain, type Steps } from '../../shared/util/background';
import { bakeNoise } from '../core/noise-texture';
import { asphaltPatch, asphaltWear, bakeGroundWear, grained, paintedLine, roadCoords, type WearScale } from './ground-wear';
import { Decor, DECOR_HIGH, DECOR_LOW, type DecorOptions } from './decor';
import { boxByFace, faceted, instanced, merge } from '../core/geometry-utils';
import { mergeSharedMaterialSteps } from '../core/merge-shared-material';
import { buildChristmas } from './christmas';
import { christmasLayoutSteps } from './christmas-layout';
import { JUNCTION_REACH_M } from './junction-shape';
import { groundJunctions, junctionLines, junctionPad } from './junctions';
import { buildMarie } from './marie';
import { buildRichard } from './richard';
import { fbm, mulberry32, smoothstep, valueNoise } from '../core/noise';
import { PALETTE } from '../core/palette';
import { buildHairpinSigns, hairpinSigns } from './hairpin-signs';
import { buildPlaces } from './places';
import { buildCableCar, type CabinPose } from './cable-car';
import { buildCosmicSky } from './cabins/cosmic-sky';
import { cosmicVeil } from './cabins/ride-envelope';
import { buildRealMountainsSteps, realMountainsReach } from './real-mountains';
import { buildRealSites } from './real-sites';
import { buildBridges } from './bridges';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import { buildCityBuildings } from './city-buildings';
import { inflateChristmas } from './baked-christmas';
import { inflateTerrain } from './baked-terrain';
import { inflateCityBuildings, inflateCityStreets } from './baked-city';
import type { BakedWorld, BakeSink } from './baked-world';
import { inflateSpots } from './baked-spots';
import { buildCityStreets } from './city-streets';
import { buildRaceDay } from './race-day';
import { tremblantLifeGroup, tremblantLifeSpots } from './tremblant-life';
import { FINISH_LINE, raceClearings } from './race-day-layout';
import type { Storefront } from './storefronts';
import { alleyLanes, crossAsphalt, crossSidewalks, crosswalks } from './cross-ground';
import { ALLEY_HALF_M, ALLEY_REACH_M, alleySpotsSteps, cityMouths, crossClearings, inCrossStreet, openSpans, type Alley, type Mouth } from './cross-streets';
import { cityStreetStretches } from './street-stretches';
import { CURB_OUT_M, PARKING_OUT_M, SIDEWALK_LIFT_M, SIDEWALK_OUT_M } from './street-layout';
import { buildRealBuildings } from './real-buildings';
import { buildRoadside } from './roadside';
import { buildSkiArea } from './ski-area';
import { coverWithSnow } from './snow-cover';
import { Snowfall, SNOWFLAKES, snowIntensity } from './snowfall';
import { WinterMask } from './winter';
import { buildTremblantRoadside, tremblantCutClearings } from './tremblant-roadside';
import { NearField } from './near-field';
import { buildSkyRoadSteps } from './sky-road';
import { GROUND_PLANE_RENDER_ORDER, Terrain, type SampledGrid } from './terrain';
import { forestCover } from './vegetation';
import { RoadSamples } from './road-samples';
import { ASPHALT_LIFT_M, FAR_MARGIN_M, ROAD_HALF, sideOf, type WaterHit, type WorldLayout } from './world-layout';

/**
 * Portée de la caméra, en m : les montagnes et les nuages du côté opposé du réseau sont à plus de 15 km. La précision
 * de profondeur dépend du plan proche, pas de celui-ci.
 */
export const CAMERA_FAR_M = 20000;

/** Part d'une image donnée à la construction du relief au fil de la route, en ms. */
const STREAM_SLICE_MS = 3;

export interface World {
  group: THREE.Group;
  sky: THREE.Mesh;
  sun: SunLight;
  /** Construit d'un coup le décor autour de (x, z) : à l'ouverture de la vue. */
  prime(x: number, z: number): void;
  /**
   * `prime` par étapes, un morceau de terrain ou de décor à la fois : à dérouler avec `Background.run`. `nearOnly` :
   * seulement les abords (assez pour la première image) ; le reste se complète avec `fillSteps`.
   */
  primeSteps(x: number, z: number, nearOnly?: boolean): Steps;
  /**
   * Complète en tâche de fond ce que `primeSteps(x, z, true)` a laissé. Tant qu'elle tourne, `update` ne construit rien
   * (les deux construiraient les mêmes morceaux) ; elle peut tourner pendant qu'on roule.
   */
  fillSteps(x: number, z: number): Steps;
  /** Change la lumière, le ciel et la brume : l'ambiance du parcours choisi. */
  setAmbiance(a: Ambiance): void;
  /**
   * Anime les éléments vivants du décor (Marie et sa roue, Richard et son escalier) et peuple le terrain et le décor autour du cycliste.
   * Marie disparaît quand le cycliste en est loin.
   */
  update(dtS: number, rider?: { x: number; y: number; z: number }): void;
  /** Tours de piste bouclés par le joueur : le vélodrome les affiche (tableau, écran géant) et sonne la cloche. */
  setVelodromeLaps(n: number): void;
  /** Allège ou retire les ombres du soleil (appareil à la peine, `ShadowRelief`), sans recompiler aucun matériau. */
  setShadows(level: ShadowLevel): void;
  /**
   * La vitesse du cycliste fait courir la lumière sur la Route arc-en-ciel ; `cabin` place la cabine (ascenseur ou
   * téléphérique) pendant qu'il y est, et fait tomber la nuit étoilée du trajet.
   */
  setRide(speedMs: number, cabin?: CabinPose): void;
  /**
   * Montre ou cache les cabines selon la place du cycliste, avant la préparation des matériaux : ce qui est loin ne se
   * prépare pas avant la première image (`compileRest` s'en charge ensuite).
   */
  placeCabins(rider: { x: number; y: number; z: number }): void;
  /**
   * Après la pose de la caméra, à chaque image : en hiver, les flocons autour d'elle et une brume plus blanche, selon la
   * part d'hiver à sa place (`WinterMask`). Sans effet hors de la saison.
   */
  weather(camera: THREE.Vector3, mood: Mood): void;
  /** Il neige à l'image (pour les scénarios de bout en bout). */
  readonly snowing: boolean;
  /** Ce qui est construit en ce moment, pour les mesures. */
  stats(): { chunks: number; decorInstances: number; coarseNearRoad: number };
  /** Ce que le décor a semé autour du cycliste (pour les scénarios de bout en bout). */
  decorCounts(): { trees: number; bushes: number; tufts: number; rocks: number };
}

/**
 * Abords construits avant la première image quand le reste peut suivre en tâche de fond (`primeSteps(x, z, true)`) :
 * la route et ses deux virages devant soi. Au-delà, le relief lointain grossier tient lieu de sol le temps que les
 * morceaux arrivent, en une ou deux secondes.
 */
const NEAR_TERRAIN_M = 400;
const NEAR_DECOR_M = 300;

export interface WorldOptions {
  decor: DecorOptions;
  /** Rayon de relief et de décor construits autour du cycliste, en m. */
  terrainRadiusM: number;
  decorRadiusM: number;
  /** Nombre de nuages. */
  clouds: number;
  /** Découpage de l'anneau de montagnes autour du réseau. */
  mountainSegments: number;
  /** Définition de chaque cascade d'ombre. */
  shadowMapSize: number;
  /** Taille des textures du sol : 1, ou 0,5 sur un écran tactile. */
  wearScale: WearScale;
  /** Décorer les carrefours pour Noël. */
  christmas?: boolean;
  /** Saison d'hiver (`isWinterSeason`) : Montréal et Mont-Tremblant sous la neige. */
  winter?: boolean;
  /** Flocons qui tombent autour de la caméra, en hiver (`SNOWFLAKES`). */
  snowflakes: number;
  /** Le monde précalculé de la saison (`baked-world.ts`), relu au lieu d'être recalculé ; ce qui y manque se calcule. */
  baked?: BakedWorld;
  /** Reçoit ce que la construction a calculé, pour l'écrire (`npm run bake`). Une famille relue n'y figure pas. */
  capture?: BakeSink;
}

export const WORLD_HIGH: WorldOptions = {
  decor: DECOR_HIGH,
  terrainRadiusM: 1200,
  decorRadiusM: 800,
  clouds: 60,
  mountainSegments: 256,
  shadowMapSize: 2048,
  wearScale: 1,
  snowflakes: SNOWFLAKES.high,
};
export const WORLD_LOW: WorldOptions = {
  decor: DECOR_LOW,
  terrainRadiusM: 800,
  decorRadiusM: 480,
  clouds: 30,
  mountainSegments: 192,
  shadowMapSize: 1024,
  wearScale: 0.5,
  snowflakes: SNOWFLAKES.low,
};

/* ---------- Routes ---------- */

/** Une route est tenue à l'écart des bouts : pas de tirets ni de lignes dans la zone d'un carrefour, en m. */
const JUNCTION_CLEAR_M = JUNCTION_REACH_M;
/** Largeur du bas-côté sableux, mesurée depuis l'axe de la route, en m. */
const SHOULDER_OUT_M = 4.5;
/** Couleurs des bas-côtés d'une vraie route qui change d'allure : trottoir, gravier, terre de sous-bois. */
const SIDEWALK = 0xb9b6ae;
/** La bordure de béton des rues de Montréal. */
const CURB = 0xd6d2c8;
const GRAVEL = 0x9a8f7e;
const EARTH = 0x7a6248;
/** Rayon de la placette ronde d'un bout de route (demi-tour, pied d'ascenseur), en m. */
const JUNCTION_RADIUS_M = 12;
/** Rayon gardé libre le long de l'arrivée de Montréal un jour de course, depuis l'axe, en m. */
const RACE_CLEAR_M = 13;

type Keep = (e: Edge, i: number, s0: number, s1: number) => boolean;

/**
 * Bande de largeur variable le long de chaque route, de `latA` à `latB` (positif = à gauche), en pas de `stepM`.
 * Un seul maillage pour toutes les routes : quelques appels de dessin pour tout le réseau.
 */
export function* ribbonSteps(
  layout: WorldLayout,
  latA: number,
  latB: number,
  lift: number | ((lat: number) => number),
  stepM: number,
  keep: Keep = () => true,
  span: (e: Edge) => { from: number; to: number } | { from: number; to: number }[] = (e) => ({ from: 0, to: e.lengthM }),
  /** Les points de l'axe déjà calculés : partagés entre les bandes d'un même réseau. */
  samples: RoadSamples = new RoadSamples(layout),
): Steps<THREE.BufferGeometry> {
  const parts: THREE.BufferGeometry[] = [];
  const liftAt = typeof lift === 'number' ? () => lift : lift;
  for (const [e, { from, to }] of layout.edges.flatMap((e) => [span(e)].flat().map((part) => [e, part] as const))) {
    yield;
    const n = Math.max(1, Math.round((to - from) / stepM));
    const pos: number[] = [];
    const idx: number[] = [];
    const road: number[] = [];
    const drawn = e.def.surface !== 'track';
    for (let i = 0; i < n; i++) {
      if (i % 256 === 255) yield; // une grande route compte des milliers de bandes : on rend la main en chemin
      const s0 = from + (i * (to - from)) / n;
      const s1 = from + ((i + 1) * (to - from)) / n;
      if (!drawn || !keep(e, i, s0, s1)) continue;
      // Le vélodrome dessine lui-même sa piste et sa route d'accès.
      if (samples.underVelodrome(e, (s0 + s1) / 2)) continue;
      const base = pos.length / 3;
      for (const s of [s0, s1]) {
        const p = samples.at(e, s);
        pos.push(p.x + p.sideX * latA, p.y + liftAt(latA), p.z + p.sideZ * latA, p.x + p.sideX * latB, p.y + liftAt(latB), p.z + p.sideZ * latB);
      }
      road.push(...roadCoords(latA, latB, s0, s1, layout.network.characterAt(e.id, (s0 + s1) / 2) === undefined));
      idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('roadUv', new THREE.Float32BufferAttribute(road, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(g);
  }
  return parts.length ? mergeGeometries(parts)! : new THREE.BufferGeometry();
}

/** La route par étapes : une bande (chaussée, bas-côté, ligne) à la fois. */
function* buildRoad(layout: WorldLayout, winter: WinterMask, mouths: readonly Mouth[], alleys: readonly Alley[]): Steps<THREE.Group> {
  const out = new THREE.Group();
  const samples = new RoadSamples(layout);
  const asphaltMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
  type Paint = NonNullable<THREE.MeshStandardNodeMaterial['colorNode']>;
  asphaltMat.colorNode = asphaltWear() as unknown as Paint;
  // Les carrefours et les placettes n'ont pas de coordonnées de route : le seul grain.
  const padMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
  padMat.colorNode = asphaltPatch() as unknown as Paint;
  // Chaussée et bas-côtés s'arrêtent au raccord des carrefours, qui ont leur propre forme.
  const junctionList = groundJunctions(layout);
  const shaped = junctionList.filter((j) => !j.node.turnaround && j.arms.length >= 2);
  const cuts = new Map(shaped.flatMap((j) => j.arms.map((a) => [`${a.edge.id}@${j.node.id}`, Math.min(JUNCTION_REACH_M, a.edge.lengthM / 2)] as const)));
  const between = (e: Edge) => ({ from: cuts.get(`${e.id}@${e.from.id}`) ?? 0, to: e.lengthM - (cuts.get(`${e.id}@${e.to.id}`) ?? 0) });
  const asphalt = new THREE.Mesh(yield* ribbonSteps(layout, -ROAD_HALF, ROAD_HALF, ASPHALT_LIFT_M, 4, undefined, between, samples), asphaltMat);
  asphalt.receiveShadow = true;
  out.add(asphalt);
  yield;

  // Bas-côté : une bande de chaque côté, posée sous la chaussée, qui donne un bord net au gazon. Sableux sur la route
  // ordinaire ; là où la vraie route change d'allure (`RoadCharacter`), un accotement asphalté (voie rapide, bretelle),
  // un trottoir (rue de ville), du gravier (route de campagne), de la terre (route de parc).
  const sandMat = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  sandMat.colorNode = grained(PALETTE.sand) as unknown as Paint;
  const plainMat = (hex: number) => {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
    m.colorNode = grained(new THREE.Color(hex)) as unknown as Paint;
    return m;
  };
  // En hiver, le sable, le gravier et la terre du bas-côté se couvrent de neige tassée ; l'accotement asphalté et le trottoir restent déneigés.
  const gravelMat = plainMat(GRAVEL);
  const earthMat = plainMat(EARTH);
  for (const m of [sandMat, gravelMat, earthMat]) coverWithSnow(m, winter, { flat: [0, 0.3], tone: PALETTE.snowPacked, shade: PALETTE.snowPacked });
  const character = (e: Edge, s0: number, s1: number) => layout.network.characterAt(e.id, (s0 + s1) / 2);
  // Les rues de Montréal ont leur coupe (`street-layout.ts`) : stationnement, bordure, trottoir large, interrompus aux
  // débouchés des rues transversales, qui n'ont que leur chaussée.
  const streets = cityStreetStretches(layout);
  type Spans = (side: 1 | -1) => (e: Edge) => { from: number; to: number }[];
  const openAt = (e: Edge, side: 1 | -1) => mouths.filter((m) => m.edge === e.id && m.side === side);
  const street: Spans = (side) => (e) => streets.filter((t) => t.edge === e.id).flatMap((t) => openSpans(t.from, t.to, openAt(e, side)).map(([from, to]) => ({ from, to })));
  const apron: Spans = (side) => (e) => openAt(e, side).map(({ from, to }) => ({ from, to }));
  const besideStreets: Spans = () => (e) => openSpans(between(e).from, between(e).to, streets.filter((t) => t.edge === e.id)).map(([from, to]) => ({ from, to }));
  const all: Keep = () => true;
  const sidewalkMat = plainMat(SIDEWALK);
  const shoulders: { mat: THREE.Material; lift: number | ((lat: number) => number); in?: number; out: number; keep: Keep; spans?: Spans }[] = [
    { mat: sandMat, lift: 0.025, out: SHOULDER_OUT_M, keep: (e, _i, s0, s1) => character(e, s0, s1) === undefined },
    { mat: asphaltMat, lift: 0.03, out: SHOULDER_OUT_M, keep: (e, _i, s0, s1) => ['highway', 'ramp'].includes(character(e, s0, s1) ?? '') },
    { mat: sidewalkMat, lift: SIDEWALK_LIFT_M, out: SHOULDER_OUT_M, keep: (e, _i, s0, s1) => character(e, s0, s1) === 'town', spans: besideStreets },
    { mat: asphaltMat, lift: 0.03, out: PARKING_OUT_M, keep: all, spans: street },
    // La bordure monte depuis la chaussée de la bande : sans quoi le sol se voit sous elle.
    { mat: plainMat(CURB), lift: (lat) => (Math.abs(lat) > PARKING_OUT_M ? 0.2 : 0.03), in: PARKING_OUT_M, out: CURB_OUT_M, keep: all, spans: street },
    { mat: sidewalkMat, lift: SIDEWALK_LIFT_M, in: CURB_OUT_M, out: SIDEWALK_OUT_M, keep: all, spans: street },
    // À la hauteur de la bande de stationnement, qu'il prolonge : une marche laisserait voir le sol entre les deux.
    { mat: asphaltMat, lift: 0.03, out: SIDEWALK_OUT_M, keep: all, spans: apron },
    { mat: gravelMat, lift: 0.025, out: SHOULDER_OUT_M - 0.8, keep: (e, _i, s0, s1) => character(e, s0, s1) === 'country' },
    { mat: earthMat, lift: 0.025, out: SHOULDER_OUT_M - 1.2, keep: (e, _i, s0, s1) => character(e, s0, s1) === 'park' },
  ];
  for (const sh of shoulders) {
    const inner = sh.in ?? ROAD_HALF - 0.2;
    for (const [a, b] of [[-sh.out, -inner], [inner, sh.out]] as const) {
      const geo = yield* ribbonSteps(layout, a, b, sh.lift, 4, sh.keep, sh.spans?.(a < 0 ? -1 : 1) ?? between, samples);
      if (!geo.getAttribute('position')) continue;
      const shoulder = new THREE.Mesh(geo, sh.mat);
      shoulder.receiveShadow = true;
      out.add(shoulder);
      yield;
    }
  }

  // Les rues transversales et les ruelles de Montréal (`cross-ground.ts`).
  // Un maillage par tranche : chacun se calcule en 30 ms environ.
  const crossing = [[() => crossAsphalt(layout, mouths), asphaltMat], [() => crossSidewalks(layout, mouths), sidewalkMat], [() => alleyLanes(layout, alleys), gravelMat]] as const;
  for (const [build, mat] of crossing) {
    yield;
    const geo = build();
    if (!geo.getAttribute('position').count) continue;
    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    out.add(ground);
    yield;
  }

  // Les carrefours : un revêtement qui épouse les routes, avec ses angles ronds, son bas-côté et ses lignes de bord.
  const pads: THREE.BufferGeometry[] = [];
  const verges: THREE.BufferGeometry[] = [];
  const cornerLines: THREE.BufferGeometry[] = [];
  for (const { node: n, arms } of junctionList) {
    yield;
    // Au bout d'une route, c'est la placette du demi-tour : sa boucle (`U_TURN_R` + demi-chaussée) y tient.
    if (n.turnaround || arms.length < 2) {
      pads.push(new THREE.CircleGeometry(JUNCTION_RADIUS_M, 28).rotateX(-Math.PI / 2).translate(n.x, layout.y(n.altitude, n.x, n.z) + 0.035, n.z));
      continue;
    }
    pads.push(junctionPad(layout, n, arms, ROAD_HALF, 0.035));
    verges.push(junctionPad(layout, n, arms, SHOULDER_OUT_M, 0.02));
    cornerLines.push(...junctionLines(layout, n, arms, 0.06));
  }
  const junctions = new THREE.Mesh(merge(pads), padMat);
  const junctionVerges = new THREE.Mesh(merge(verges), sandMat);
  junctions.receiveShadow = true;
  junctionVerges.receiveShadow = true;
  out.add(junctions, junctionVerges);

  // Ligne centrale jaune en tirets (3 m peints, 6 m de vide), bords blancs continus, hors de la zone des carrefours.
  const yellow = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 });
  yellow.colorNode = paintedLine(PALETTE.centerLine) as unknown as Paint;
  const white = new THREE.MeshStandardNodeMaterial({ roughness: 0.75 });
  white.colorNode = paintedLine(PALETTE.edgeLine) as unknown as Paint;
  const inside: Keep = (e, _i, s0, s1) => s0 > JUNCTION_CLEAR_M && s1 < e.lengthM - JUNCTION_CLEAR_M;
  // Ni ligne de rive en ville (le trottoir borde la chaussée) ni à la campagne.
  const edged: Keep = (e, i, s0, s1) => inside(e, i, s0, s1) && !['town', 'country'].includes(character(e, s0, s1) ?? '');
  yield;
  const dashes = new THREE.Mesh(yield* ribbonSteps(layout, -0.08, 0.08, 0.06, 3, (e, i, s0, s1) => i % 3 === 0 && inside(e, i, s0, s1), undefined, samples), yellow);
  yield;
  const edgeL = new THREE.Mesh(yield* ribbonSteps(layout, -ROAD_HALF + 0.25, -ROAD_HALF + 0.4, 0.06, 4, edged, undefined, samples), white);
  yield;
  const edgeR = new THREE.Mesh(yield* ribbonSteps(layout, ROAD_HALF - 0.4, ROAD_HALF - 0.25, 0.06, 4, edged, undefined, samples), white);
  const zebras = crosswalks(layout, mouths);
  if (zebras.getAttribute('position').count) {
    const painted = new THREE.Mesh(zebras, white);
    painted.receiveShadow = true;
    out.add(painted);
  }
  const corners = new THREE.Mesh(merge(cornerLines), white);
  for (const m of [dashes, edgeL, edgeR, corners]) {
    m.receiveShadow = true;
    out.add(m);
  }
  // Les deux côtés d'un bas-côté, les deux bords blancs, l'accotement asphalté et la chaussée : une matière, un dessin.
  yield* mergeSharedMaterialSteps(out);
  return out;
}

/* ---------- Clôture ---------- */

/** Clôture en bois sur le bord droit, par tronçons : piquets tous les 2,6 m et deux lisses. */
/** Piquets ou lisses posés entre deux pauses : une tranche de quelques ms, même sur un téléphone. */
const FENCE_PER_SLICE = 512;

/** La clôture, par étapes : plus de 20 ms d'un bloc sur ordinateur, 80 ms sur un téléphone. */
export function* buildFenceSteps(layout: WorldLayout): Steps<THREE.Group> {
  const lat = -(ROAD_HALF + 2.3); // côté négatif : à droite dans le sens de définition de la route
  const step = 2.6;
  const posts: THREE.Vector3[][] = [];
  for (const l of layout.network.landmarks) {
    if (l.kind !== 'fence') continue;
    const e = layout.network.edges.get(l.edge)!;
    const out: THREE.Vector3[] = [];
    for (let s = l.from; s <= l.to; s += step) {
      if (out.length % FENCE_PER_SLICE === FENCE_PER_SLICE - 1) yield;
      const p = e.pointAt(s);
      const side = sideOf(e.headingAt(s));
      const x = p.x + side.x * lat;
      const z = p.z + side.z * lat;
      out.push(new THREE.Vector3(x, layout.groundY(x, z), z));
    }
    posts.push(out);
  }
  const g = new THREE.Group();
  const nPosts = posts.reduce((n, l) => n + l.length, 0);
  if (!nPosts) return g;
  const nRails = posts.reduce((n, l) => n + 2 * Math.max(0, l.length - 1), 0);
  const postGeo = faceted(new THREE.CylinderGeometry(0.075, 0.085, 1.25, 7).translate(0, 0.55, 0));
  const railGeo = new THREE.BoxGeometry(0.07, 0.11, 1); // le long de z, longueur 1 (étirée par instance)
  const postMesh = instanced(postGeo, nPosts, { color: PALETTE.wood, roughness: 0.9 });
  const railMesh = instanced(railGeo, Math.max(1, nRails), { color: PALETTE.wood, roughness: 0.9 });
  const dummy = new THREE.Object3D();
  const mid = new THREE.Vector3();
  let ip = 0;
  let ir = 0;
  for (const line of posts) {
    for (const [k, q] of line.entries()) {
      if (ip % FENCE_PER_SLICE === FENCE_PER_SLICE - 1) yield;
      dummy.position.copy(q);
      dummy.rotation.set(0, k * 1.7, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postMesh.setMatrixAt(ip++, dummy.matrix);
      const next = line[k + 1];
      if (!next) continue;
      for (const h of [0.5, 0.95]) {
        mid.copy(q).add(next).multiplyScalar(0.5);
        dummy.position.set(mid.x, mid.y + h, mid.z);
        dummy.scale.set(1, 1, q.distanceTo(next) + 0.12);
        dummy.lookAt(next.x, next.y + h, next.z);
        dummy.updateMatrix();
        railMesh.setMatrixAt(ir++, dummy.matrix);
      }
    }
  }
  railMesh.count = ir;
  g.add(postMesh, railMesh);
  return g;
}

/* ---------- Arches ---------- */

function bannerTexture(text: string): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = `#${PALETTE.gantry.getHexString()}`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = PALETTE.accent;
  ctx.fillRect(0, canvas.height - 10, canvas.width, 10);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 64px "Barlow Condensed", "Arial Narrow", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 - 4, canvas.width - 60);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Portique au-dessus de la route à l'abscisse `s`, avec une banderole lisible des deux côtés. */
function buildArch(layout: WorldLayout, edge: Edge, s: number, text: string): THREE.Group {
  const g = new THREE.Group();
  const navy = new THREE.MeshStandardNodeMaterial({ color: PALETTE.gantry, roughness: 0.6 });
  const span = ROAD_HALF + 0.9;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.6, 0.4).translate(0, 2.8, 0), navy);
    post.position.x = side * span;
    post.castShadow = true;
    g.add(post);
  }
  const tex = bannerTexture(text);
  const face = tex ? new THREE.MeshStandardNodeMaterial({ map: tex, roughness: 0.7 }) : navy;
  const width = 2 * span + 0.6;
  const banner = boxByFace(width, width / 8, 0.25, [navy, navy, navy, navy, face, face]);
  banner.position.y = 5.6 - width / 16;
  banner.castShadow = true;
  g.add(banner);

  const p = edge.pointAt(s);
  const h = edge.headingAt(s);
  const y = layout.y(edge.altitudeAt(s), p.x, p.z);
  g.position.set(p.x, y, p.z);
  g.lookAt(p.x + Math.cos(h), y, p.z + Math.sin(h));
  return g;
}

function buildArches(layout: WorldLayout): THREE.Group {
  const g = new THREE.Group();
  for (const l of layout.network.landmarks) {
    if (l.kind === 'arch') g.add(buildArch(layout, layout.network.edges.get(l.edge)!, l.s, l.text));
  }
  return g;
}

/* ---------- Lacs ---------- */

/** Maille de la surface d'un lac, en m. */
const WATER_CELL_M = 10;
/** Mailles au plus dans la boîte d'un lac. */
const WATER_MAX_CELLS = 20_000;
/** La surface déborde de la rive de cette distance : son bord se perd dans la berge, en m. */
const WATER_OVERLAP_M = 12;
/** Distance à la rive à laquelle l'eau prend sa couleur du large, en m. */
const WATER_DEEP_M = 45;

/**
 * Eau d'un lac : claire près de la rive, sombre au large, teintée par le ciel aux angles rasants, avec deux trains de
 * vaguelettes qui se croisent pour accrocher le soleil.
 */
function waterMaterial(tones: Tones, winter: WinterMask): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.2, metalness: 0 });
  const base = mix(color(PALETTE.waterShallow), color(PALETTE.waterDeep), attribute('depth', 'float'));
  // La surface est horizontale : l'angle du regard se lit sur sa seule composante verticale.
  const facing = normalize(cameraPosition.sub(positionWorld)).y.max(0);
  mat.colorNode = mix(base, tones.horizon, pow(float(1).sub(facing), 3).mul(0.6)) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['colorNode']>;
  const p = positionWorld;
  const dx = sin(p.x.mul(0.31).add(p.z.mul(0.17)).add(time.mul(1.1))).mul(0.045).add(sin(p.x.mul(-0.83).add(p.z.mul(0.49)).add(time.mul(1.7))).mul(0.03));
  const dz = sin(p.z.mul(0.27).sub(p.x.mul(0.21)).add(time.mul(0.9))).mul(0.045).add(sin(p.z.mul(0.91).add(p.x.mul(0.37)).add(time.mul(1.5))).mul(0.03));
  mat.normalNode = transformNormalToView(normalize(vec3(dx, 1, dz))) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['normalNode']>;
  // En hiver, les lacs de Mont-Tremblant gèlent : une glace bleu pâle, mate, sans vaguelettes.
  if (winter.active) {
    const frozen = winter.node();
    mat.colorNode = mix(mat.colorNode as unknown as Node<'vec3'>, color(PALETTE.ice), frozen) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['colorNode']>;
    mat.roughnessNode = mix(float(0.2), float(0.9), frozen) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['roughnessNode']>;
    mat.normalNode = transformNormalToView(normalize(mix(vec3(dx, 1, dz), vec3(0, 1, 0), frozen))) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['normalNode']>;
  }
  return mat;
}

/**
 * Surface des lacs : une grille plane au niveau de chaque lac, réduite aux mailles qui touchent l'eau. Elle suit la
 * même rive que le terrain (`WorldLayout.waterAt`) et la déborde un peu, pour que son bord soit pris dans la berge.
 */
function* buildWaterSteps(layout: WorldLayout, tones: Tones, winter: WinterMask): Steps<THREE.Group> {
  const out = new THREE.Group();
  const hit: WaterHit = { sd: Infinity, level: 0, beach: 0 };
  const mat = waterMaterial(tones, winter);
  for (const lake of layout.lakes) {
    const minX = Math.min(...lake.shore.map((q) => q[0]));
    const minZ = Math.min(...lake.shore.map((q) => q[1]));
    const spanX = Math.max(...lake.shore.map((q) => q[0])) - minX;
    const spanZ = Math.max(...lake.shore.map((q) => q[1])) - minZ;
    // Un grand lac (le lac Tremblant fait 10 km) prend une maille plus large : le bord de la surface, qui déborde sous la
    // berge, reste caché, et le nombre de mailles reste borné.
    const cell = Math.max(WATER_CELL_M, Math.ceil(Math.sqrt((spanX * spanZ) / WATER_MAX_CELLS)));
    const x0 = minX - 3 * cell;
    const z0 = minZ - 3 * cell;
    const nx = Math.ceil((spanX + 6 * cell) / cell);
    const nz = Math.ceil((spanZ + 6 * cell) / cell);
    const cols = nx + 1;
    const sd = new Float32Array(cols * (nz + 1));
    for (let b = 0; b <= nz; b++) {
      if (b % 4 === 3) yield;
      for (let a = 0; a <= nx; a++) sd[b * cols + a] = layout.waterAt(x0 + a * cell, z0 + b * cell, hit).sd;
    }

    const y = layout.y(lake.level, x0, z0);
    const slot = new Int32Array(cols * (nz + 1)).fill(-1);
    const pos: number[] = [];
    const depth: number[] = [];
    const idx: number[] = [];
    const vertex = (a: number, b: number) => {
      const k = b * cols + a;
      if (slot[k]! < 0) {
        slot[k] = pos.length / 3;
        pos.push(x0 + a * cell, y, z0 + b * cell);
        depth.push(Math.min(1, Math.max(0, -sd[k]! / WATER_DEEP_M)));
      }
      return slot[k]!;
    };
    for (let b = 0; b < nz; b++) {
      if (b % 16 === 15) yield;
      for (let a = 0; a < nx; a++) {
        const k = b * cols + a;
        if (Math.min(sd[k]!, sd[k + 1]!, sd[k + cols]!, sd[k + cols + 1]!) > Math.max(WATER_OVERLAP_M, cell)) continue;
        const v00 = vertex(a, b);
        const v10 = vertex(a + 1, b);
        const v01 = vertex(a, b + 1);
        const v11 = vertex(a + 1, b + 1);
        idx.push(v00, v01, v10, v10, v01, v11); // faces vers le haut
      }
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  // Tous les lacs en un seul maillage : on en voyait seize à la fois au Col (la brume est trop fine pour cacher les plus
  // lointains), chacun un appel de dessin. Les lacs d'un monde pèsent ensemble moins de 100 000 triangles.
  yield* mergeSharedMaterialSteps(out);
  return out;
}

/* ---------- Horizon : montagnes, nuages et ciel ---------- */

/** Exposant du dégradé du ciel : plus il est petit, plus le bleu du zénith descend vers l'horizon. */
const SKY_CURVE = 0.5;
/** Finesse du semis d'étoiles : cases du ciel par rayon (une étoile occupe une case). */
const STAR_GRID = 420;
/** Axe du grand cercle de la Voie lactée. */
const MILKY_WAY = new THREE.Vector3(0.35, 0.45, 0.82).normalize();
/** Cosinus du rayon apparent du disque du soleil (2,2°, plus gros que le vrai : style des maquettes). */
const SUN_DISC_COS = Math.cos((2.2 * Math.PI) / 180);
/** Portée des ombres portées autour de la caméra, en m. */
const SHADOW_RANGE_M = 80;
/**
 * Rayon du pied des montagnes dans la direction `a` (rad), depuis le centre du réseau : un rectangle arrondi qui suit
 * la boîte du réseau à `FAR_MARGIN_M` près. Un cercle laisserait les montagnes deux fois plus loin sur les petits côtés.
 */
function horizonRadius(layout: WorldLayout, a: number): number {
  const b = layout.home;
  const hx = (b.maxX - b.minX) / 2 + FAR_MARGIN_M + 150;
  const hz = (b.maxZ - b.minZ) / 2 + FAR_MARGIN_M + 150;
  return Math.pow(Math.pow(Math.abs(Math.cos(a)) / hx, 4) + Math.pow(Math.abs(Math.sin(a)) / hz, 4), -0.25);
}

/** Dérive des nuages autour du centre du réseau, en rad/s : 8 m/s à 3 km du centre. */
const CLOUD_DRIFT_RAD_S = 0.0027;
/** Profondeur de la chaîne, du pied aux derniers sommets, en m. */
const MOUNTAIN_DEPTH_M = 3200;
/** Part de blanc dans la brume au cœur de l'hiver (Montréal, Mont-Tremblant). */
const WINTER_HAZE = 0.3;

/** Altitude de la limite des neiges sur la chaîne, en m. */
const SNOW_LINE_M = 880;

/**
 * Chaîne de montagnes autour du réseau, à facettes nettes, en deux plans : des contreforts boisés, puis des sommets
 * découpés et enneigés. Elle ferme l'horizon que le relief proche (qui retombe à plat à `FAR_MARGIN_M` des routes)
 * laisserait plat.
 */
function* buildMountainsSteps(layout: WorldLayout, segments: number, winter: WinterMask): Steps<THREE.Mesh> {
  const { x: cx, z: cz } = layout.center;
  const rings = 26;
  const pos = new Float32Array(segments * (rings + 1) * 3);
  const col = new Float32Array(segments * (rings + 1) * 3);
  const c = new THREE.Color();
  const bump = (t: number, a: number, b: number) => (t <= a || t >= b ? 0 : Math.pow(Math.sin((Math.PI * (t - a)) / (b - a)), 1.4));
  for (let i = 0; i < segments; i++) {
    if (i % 8 === 7) yield;
    const a = (i / segments) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const r0 = horizonRadius(layout, a);
    // Grands massifs (basse fréquence) découpés en sommets et en cols (haute fréquence, en crêtes).
    const massif = 620 + 900 * smoothstep(-0.5, 0.4, fbm(ca * 2.2 + 7, sa * 2.2 + 3, 4));
    const crest = 0.55 + 0.65 * Math.pow(1 - Math.abs(fbm(ca * 9 + 2, sa * 9 + 5, 2)), 2);
    const peak = massif * crest;
    const foot = 230 + 190 * (0.5 + 0.5 * fbm(ca * 5 + 1, sa * 5 + 9, 3));
    // La ligne de crête n'est pas un cercle : elle avance et recule d'un massif à l'autre.
    const crestAt = 0.26 + 0.1 * fbm(ca * 3 + 11, sa * 3 + 4, 2);
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;
      const r = r0 + MOUNTAIN_DEPTH_M * t;
      const x = cx + r * ca;
      const z = cz + r * sa;
      const detail = 0.82 + 0.36 * fbm(x * 0.004, z * 0.004, 3);
      const h = (foot * bump(t, -0.05, 0.46) + peak * bump(t, crestAt, 1)) * detail;
      const k = (i * (rings + 1) + j) * 3;
      pos[k] = x;
      // Elle s'efface devant la montagne mesurée d'une région réelle, qui prend sa place.
      pos[k + 1] = h * (1 - layout.realWeight(x, z)) - 2;
      pos[k + 2] = z;
      const snowLine = SNOW_LINE_M + 90 * valueNoise(x * 0.004, z * 0.004);
      c.copy(PALETTE.mountainGrass).lerp(PALETTE.forestFloor, 0.75 * forestCover(x, z) * (1 - smoothstep(280, 520, h)));
      c.lerp(PALETTE.mountainRock, smoothstep(0.42 * snowLine, 0.8 * snowLine, h));
      c.lerp(PALETTE.snow, smoothstep(snowLine - 40, snowLine + 40, h));
      col.set([c.r, c.g, c.b], k);
    }
  }
  yield;
  const idx: number[] = [];
  for (let i = 0; i < segments; i++) {
    const i2 = (i + 1) % segments;
    for (let j = 0; j < rings; j++) {
      const a = i * (rings + 1) + j;
      const b = i2 * (rings + 1) + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1); // normales vers le haut
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 });
  // Vue de Montréal ou de Mont-Tremblant en hiver, la chaîne est blanche elle aussi, jusqu'en bas.
  coverWithSnow(mat, winter, { flat: [0.3, 0.6] });
  yield;
  const m = new THREE.Mesh(faceted(g), mat);
  m.receiveShadow = false;
  m.frustumCulled = false;
  return m;
}

/**
 * Nuages : grappes de boules lisses aplaties. `count` nuages moyens au-dessus du pays, et moitié autant de gros cumulus
 * posés derrière les montagnes, bas sur l'horizon. Ils ne reçoivent ni la lumière de la scène (le vert du sol les
 * teintait) ni la brume (elle effacerait ceux de l'horizon) : blancs dessus, gris-bleu dessous, d'après leur orientation.
 */
function* buildCloudsSteps(layout: WorldLayout, count: number, tones: Tones): Steps<THREE.InstancedMesh> {
  const rand = mulberry32(99);
  const puffs: [number, number, number, number][] = [
    [0, 0, 0, 1],
    [1.15, -0.15, 0.2, 0.8],
    [-1.1, -0.2, -0.1, 0.75],
    [0.4, 0.45, -0.3, 0.7],
    [-0.45, 0.3, 0.45, 0.6],
  ];
  // Détail 2 (180 faces par boule) : à 180 m de haut ou plus, 320 faces ne se voient pas, et 90 nuages en font 144 000 triangles.
  const geo = merge(puffs.map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r, 2).translate(x, y, z)));
  geo.scale(1, 0.62, 0.8);
  const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
  mat.colorNode = mix(tones.cloudUnder, tones.cloudTop, tslSmoothstep(-0.55, 0.45, normalWorld.y)) as unknown as NonNullable<THREE.MeshBasicNodeMaterial['colorNode']>;
  const far = Math.round(count / 2);
  const clouds = new THREE.InstancedMesh(geo, mat, count + far);
  clouds.frustumCulled = false;
  const dummy = new THREE.Object3D();
  yield;
  // Au-dessus de la plus haute route, station de l'Alpe comprise : on ne roule pas dans un nuage plein.
  const top = layout.edges.reduce((m, e) => Math.max(m, layout.y(e.to.altitude, e.to.x, e.to.z), layout.y(e.from.altitude, e.from.x, e.from.z)), 0);
  // Les cumulus d'horizon, au-delà de tout le réseau (à l'ouest, l'Alpe va bien plus loin que le pays inventé).
  const reach = Math.max(...[layout.bounds.minX, layout.bounds.maxX].flatMap((x) => [layout.bounds.minZ, layout.bounds.maxZ].map((z) => Math.hypot(x - layout.center.x, z - layout.center.z)))) - layout.radius;
  yield;
  for (let i = 0; i < count + far; i++) {
    if (i % 24 === 23) yield; // `horizonRadius` fouille le réseau pour chaque nuage de l'horizon
    const a = rand() * Math.PI * 2;
    const horizon = i >= count;
    // Les cumulus de l'horizon sont derrière la ligne de crête : ils dépassent des cols et des sommets bas.
    const r = horizon ? horizonRadius(layout, a) + Math.max(0, reach) + 2600 + rand() * 2800 : layout.radius * (0.1 + rand() * 1.6);
    const size = horizon ? 220 + rand() * 260 : 40 + rand() * 50;
    const y = horizon ? 750 + rand() * 650 : top + 180 + rand() * 260;
    dummy.position.set(r * Math.cos(a), y, r * Math.sin(a));
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(size, size * (horizon ? 0.6 + rand() * 0.25 : 0.8 + rand() * 0.4), size);
    dummy.updateMatrix();
    clouds.setMatrixAt(i, dummy.matrix);
  }
  // Les positions sont comptées depuis le centre du réseau : tourner l'ensemble fait dériver les nuages.
  clouds.position.set(layout.center.x, 0, layout.center.z);
  return clouds;
}

/**
 * Ciel calculé par pixel : dégradé de l'horizon au zénith, lueur large vers le soleil et disque du soleil. Ses
 * couleurs et la direction du soleil viennent de l'ambiance (`tones`).
 */
function buildSky(tones: Tones): THREE.Mesh {
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
  const dir = normalize(positionLocal);
  const base = mix(tones.horizon, tones.zenith, pow(dir.y.max(0), SKY_CURVE));
  const toSun = dir.dot(tones.sunDirection).max(0);
  const halo = pow(toSun, 5).mul(tones.haloWide).add(pow(toSun, 90).mul(tones.haloTight));
  const disc = tslSmoothstep(SUN_DISC_COS, SUN_DISC_COS + 0.0003, toSun);
  // De nuit (`tones.stars`) : des étoiles, une sur trois cents cases de ciel environ, qui scintillent, et la bande
  // pâle de la Voie lactée en travers du ciel. Rien sous l'horizon.
  const cell = floor(dir.mul(STAR_GRID));
  const h = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
  const twinkle = float(0.65).add(sin(time.mul(2.3).add(h.mul(90))).mul(0.35));
  const star = tslSmoothstep(0.9968, 0.9995, h).mul(twinkle);
  // Une bande douce, plus dense par endroits le long du grand cercle (variation lente : pas de taches).
  const band = exp(dot(dir, vec3(MILKY_WAY.x, MILKY_WAY.y, MILKY_WAY.z)).pow(2).mul(-34)).mul(float(0.7).add(sin(dot(dir, vec3(3.1, 1.3, -2.2)).mul(4)).mul(0.3)));
  const night = vec3(0.8, 0.85, 1).mul(star.mul(1.6).add(band.mul(0.1))).mul(tones.stars).mul(tslSmoothstep(0, 0.12, dir.y));
  mat.colorNode = base.add(tones.glow.mul(halo.add(disc.mul(2.5)))).add(night) as unknown as NonNullable<THREE.MeshBasicNodeMaterial['colorNode']>;
  const m = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 16), mat);
  m.renderOrder = -1;
  return m;
}

/** Jusqu'où se dessinent les portes, escaliers et balcons de la ville, en m. */
const DETAIL_REACH_M = 220;
/** Et les voitures garées et le mobilier des rues : moins loin, ils sont nombreux. */
const STREET_REACH_M = 170;

export function buildWorld(layout: WorldLayout, scene: THREE.Scene, opts: WorldOptions = WORLD_HIGH, assets?: RiderAssets, womanAssets = assets): World {
  return drain(buildWorldSteps(layout, scene, opts, assets, womanAssets));
}

/**
 * `buildWorld` par étapes, un élément du monde à la fois (et le relief lointain, la route, par morceaux) : à dérouler
 * avec `Background.run` pour ne pas bloquer la page. Rien n'est ajouté à `scene` avant la dernière étape.
 */
/** `womanAssets` : le modèle de la cycliste, que porte Marie (à défaut, celui de `assets`). */
export function* buildWorldSteps(layout: WorldLayout, scene: THREE.Scene, opts: WorldOptions = WORLD_HIGH, assets?: RiderAssets, womanAssets = assets): Steps<World> {
  // Le bruit que le sol et la route lisent au pixel (`tiledNoise`).
  yield* bakeNoise();
  yield* bakeGroundWear(opts.wearScale);
  const winter = WinterMask.of(layout, opts.winter ?? false);
  const group = new THREE.Group();
  const tones = createTones(DAY);
  const clouds = yield* buildCloudsSteps(layout, opts.clouds, tones);
  yield;
  const bakedTerrain = opts.baked?.terrain ? inflateTerrain(opts.baked.terrain) : undefined;
  const terrain = yield* Terrain.build(layout, opts.terrainRadiusM, winter, bakedTerrain);
  if (!bakedTerrain) opts.capture?.terrain(terrain.backdropGrid as SampledGrid);
  const places = yield* buildPlaces(layout);
  // Les lieux réels au bord des vraies routes (églises, croix, université…), relevés dans OpenStreetMap.
  const realSites = yield* buildRealSites(layout, places.clearings, winter);
  // Les lieux seuls : la rue de Mont-Tremblant s'en écarte, mais se tient contre les maisons.
  const landmarkSpots = [...places.clearings];
  // Les maisons et les commerces de Mont-Tremblant (OpenStreetMap), hors de l'emprise des lieux.
  const realBuildings = yield* buildRealBuildings(layout, places.clearings, winter);
  // Les rues transversales de Montréal : rien ne s'y bâtit ni n'y pousse.
  const stretches = cityStreetStretches(layout);
  const mouths = stretches.length ? cityMouths(layout, stretches) : [];
  places.clearings.push(...crossClearings(layout, mouths));
  // Les immeubles du circuit de Montréal (OpenStreetMap), hors de l'emprise des lieux et des maisons déjà posés.
  const keptClearings = places.clearings.length;
  const baked = opts.baked?.cityBuildings ? inflateCityBuildings(opts.baked.cityBuildings, winter, places.clearings) : undefined;
  const cityBuildings = baked ?? (yield* buildCityBuildings(layout, places.clearings, winter, mouths));
  if (!baked) opts.capture?.cityBuildings(cityBuildings, places.clearings.slice(keptClearings));
  const footprints = (cityBuildings.userData.footprints ?? []) as CityBuilding[];
  // Les ruelles, entre les immeubles ; on n'y fait rien pousser.
  const alleys = yield* alleySpotsSteps(layout, stretches, mouths, footprints);
  for (const a of alleys) {
    const e = layout.network.edges.get(a.edge)!;
    const p = e.pointAt(a.s);
    const across = sideOf(e.headingAt(a.s));
    for (let lat = 9; lat <= ALLEY_REACH_M; lat += 3) places.clearings.push({ x: p.x + across.x * a.side * lat, z: p.z + across.z * a.side * lat, r: ALLEY_HALF_M + 1 });
  }
  // Les portes, escaliers et balcons de la ville ne se dessinent qu'autour du cycliste ; le reste des maisons et des
  // immeubles, partout où le sol est dessiné.
  const lots = [...realBuildings.children, ...cityBuildings.children] as THREE.InstancedMesh[];
  const houses = new GroundedInstances(lots.filter((m) => !m.userData.nearby));
  yield;
  const details = new NearbyInstances(lots.filter((m) => m.userData.nearby), DETAIL_REACH_M);
  yield;
  const skyRoad = yield* buildSkyRoadSteps(layout, tones);
  yield;
  // Rien ne pousse sur la placette d'un bout de route, où l'on fait demi-tour, ni sur ses abords que la boucle frôle.
  const turnarounds = [...layout.network.nodes.values()].filter((n) => n.turnaround).map((n) => ({ x: n.x, z: n.z, r: JUNCTION_RADIUS_M + 8 }));
  // Ni arbre ni rocher contre le panneau d'un virage numéroté.
  const signSpots = hairpinSigns(layout).map((h) => ({ x: h.x, z: h.z, r: 2.5 }));
  // Le décor de Noël évite les bâtiments et les abords des routes du ciel ; la végétation, elle, ne pousse pas autour de ses sapins de carrefour.
  // Précalculé, il l'est déjà débarrassé des rues transversales et de la fête du jour de course : ces deux tris n'ont pas lieu.
  const bakedXmas = opts.christmas && opts.baked?.christmas ? inflateChristmas(opts.baked.christmas) : undefined;
  const xmas = opts.christmas ? (bakedXmas ?? (yield* christmasLayoutSteps(layout, [...places.clearings, ...skyRoad.clearings]))) : undefined;
  if (xmas && !bakedXmas && mouths.length) {
    // Aucun décor de Noël au milieu d'une rue transversale.
    const open = (t: { x: number; z: number }) => !inCrossStreet(mouths, t.x, t.z, 0.5);
    xmas.canes = xmas.canes.filter(open);
    yield;
    xmas.snowmen = xmas.snowmen.filter(open);
    xmas.gifts = xmas.gifts.filter(open);
    yield;
    xmas.garlands = xmas.garlands.filter((g) => open(g.a) && open(g.b));
    yield;
  }
  // Le jour de course, à l'arrivée de Montréal : ni décor de Noël, ni rue garnie, ni arbre dans la fête.
  const raced = raceClearings(layout, RACE_CLEAR_M);
  if (xmas && !bakedXmas) {
    // La boîte des cercles d'abord : presque tous les arbres du réseau en sont loin.
    const box = raced.reduce((b, c) => ({ x0: Math.min(b.x0, c.x - c.r), x1: Math.max(b.x1, c.x + c.r), z0: Math.min(b.z0, c.z - c.r), z1: Math.max(b.z1, c.z + c.r) }), { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });
    const calm = (t: { x: number; z: number }) => t.x < box.x0 || t.x > box.x1 || t.z < box.z0 || t.z > box.z1 || !raced.some((c) => Math.hypot(c.x - t.x, c.z - t.z) < c.r);
    xmas.trees = xmas.trees.filter(calm);
    yield;
    xmas.canes = xmas.canes.filter(calm);
    xmas.snowmen = xmas.snowmen.filter(calm);
    yield;
    xmas.gifts = xmas.gifts.filter(calm);
    xmas.garlands = xmas.garlands.filter((g) => calm(g.a) && calm(g.b));
    yield;
    opts.capture?.christmas(xmas);
  }
  const treeSpots = xmas ? xmas.trees.filter((t) => t.scale === 1.5).map((t) => ({ x: t.x, z: t.z, r: 6 })) : [];
  // Les voitures garées et le mobilier des rues, autour du cycliste seulement : ils laissent la place au décor de Noël.
  const festive = xmas
    ? [
        ...xmas.canes.map((t) => ({ x: t.x, z: t.z, r: 0.4 })),
        ...xmas.snowmen.map((t) => ({ x: t.x, z: t.z, r: 1 })),
        ...xmas.gifts.map((t) => ({ x: t.x, z: t.z, r: 0.8 })),
        ...xmas.garlands.flatMap((g) => [g.a, g.b]).map((t) => ({ x: t.x, z: t.z, r: 0.2 })),
      ]
    : [];
  const bakedStreets = opts.baked?.cityStreets ? inflateCityStreets(opts.baked.cityStreets, winter) : undefined;
  const cityStreets = bakedStreets ?? (yield* buildCityStreets(layout, footprints, winter, festive, mouths, alleys, (cityBuildings.userData.storefronts ?? []) as Storefront[], raced));
  if (!bakedStreets) opts.capture?.cityStreets(cityStreets);
  yield;
  const raceDay = layout.network.edges.has(FINISH_LINE.edge) ? yield* buildRaceDay(layout) : undefined;
  const parked = new NearbyInstances(cityStreets.children as THREE.InstancedMesh[], STREET_REACH_M);
  yield;
  // Les villages et les bords de route de Mont-Tremblant : ils laissent la place aux lieux et au décor de Noël.
  const lifeSpots = opts.baked?.tremblantLife ? inflateSpots(opts.baked.tremblantLife) : yield* tremblantLifeSpots(layout, winter, [...landmarkSpots, ...festive, ...treeSpots]);
  if (!opts.baked?.tremblantLife) opts.capture?.tremblantLife(lifeSpots);
  const tremblantLife = yield* tremblantLifeGroup(lifeSpots, winter);
  const village = new NearbyInstances(tremblantLife.children as THREE.InstancedMesh[], DETAIL_REACH_M);
  yield;
  const decor = new Decor(layout, opts.decor, opts.decorRadiusM, SHADOW_RANGE_M, [...places.clearings, ...skyRoad.clearings, ...turnarounds, ...signSpots, ...treeSpots, ...raced, ...tremblantCutClearings(layout), ...(tremblantLife.userData.clearings as { x: number; z: number; r: number }[])], winter);
  yield;
  const road = yield* buildRoad(layout, winter, mouths, alleys);
  yield;
  const fence = yield* buildFenceSteps(layout);
  yield;
  const arches = buildArches(layout);
  arches.add(buildHairpinSigns(layout)); // les panneaux des virages : des repères le long de la route, comme les arches
  yield;
  // La chaîne inventée autour du pays inventé ; du côté d'une région réelle, ses vraies montagnes, d'après son relief mesuré.
  const mountains = new THREE.Group();
  mountains.add(yield* buildMountainsSteps(layout, opts.mountainSegments, winter));
  for (const region of layout.regions) if (region.terrain.length) mountains.add(yield* buildRealMountainsSteps(layout, region, winter));
  yield;
  const cableCar = buildCableCar(layout);
  yield;
  group.add(terrain.group, road, decor.group, fence, arches, mountains, clouds);

  // Sol de fond sous tout : un seul grand carré plat posé sous le relief lointain (qui ne descend jamais sous zéro). Il n'a pas
  // besoin de cellules : la lumière et la brume se calculent par pixel, et une grille de 100 m coûtait 100 000 triangles.
  const size = 2 * Math.max(layout.radius + FAR_MARGIN_M + 4000, realMountainsReach(layout) + 2000);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size, 1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshStandardNodeMaterial({ color: PALETTE.grassDark, roughness: 1 }),
  );
  plane.position.set(layout.center.x, -3, layout.center.z);
  plane.receiveShadow = true;
  plane.renderOrder = GROUND_PLANE_RENDER_ORDER;
  const water = yield* buildWaterSteps(layout, tones, winter);
  yield;
  const roadside = yield* buildRoadside(layout, opts.baked?.roadside);
  if (!opts.baked?.roadside) opts.capture?.roadside(roadside);
  const bridges = yield* buildBridges(layout);
  const skiArea = yield* buildSkiArea(layout, winter);
  const tremblantRoadside = yield* buildTremblantRoadside(layout, opts.baked?.tremblantRoadside);
  if (!opts.baked?.tremblantRoadside) opts.capture?.tremblantRoadside(tremblantRoadside);
  yield;
  // Le mobilier fixe ne se dessine qu'autour du cycliste : le petit jusqu'à la lisière du décor, les maisons, pylônes,
  // ponts et repères jusqu'à celle du relief détaillé (`NearField`).
  const near = new NearField();
  for (const g of [fence, roadside, tremblantRoadside]) yield* near.adoptSteps(g, opts.decorRadiusM); // chaque lot, rangé par cases, par tranches
  for (const g of [arches, realSites, realBuildings, bridges, skiArea]) yield* near.adoptSteps(g, opts.terrainRadiusM);
  // La ville reste en lots entiers, hors du mobilier proche : découpée par cases, ses appels de dessin se
  // multipliaient, alors que ses triangles pèsent peu. Au loin, `GroundedInstances` retire ce qui n'a pas de sol dessiné.
  yield;
  group.add(plane, water, places.group, realSites, realBuildings, cityBuildings, cityStreets, roadside, bridges, skiArea, tremblantRoadside, tremblantLife, skyRoad.group, cableCar.group);
  if (raceDay) group.add(raceDay.group);
  const christmas = xmas ? yield* buildChristmas(xmas) : undefined;
  if (christmas) group.add(christmas.group);
  // Les flocons, seulement s'il y a de l'hiver dans ce monde.
  const snowfall = winter.active ? new Snowfall(opts.snowflakes) : undefined;
  if (snowfall) group.add(snowfall.mesh);

  // Soleil fort, ciel plus faible : les faces à l'ombre restent colorées, et les facettes se lisent.
  const sun = new SunLight(DAY.sunColor, DAY.sunIntensity);
  sun.position.copy(DAY.sunDirection);
  sun.castShadow = true;
  sun.shadow.mapSize.set(opts.shadowMapSize, opts.shadowMapSize);
  // Ombres portées sur 80 m seulement. Plus loin, les arbres tiennent au sol par leur ombre de contact (`decor.ts`).
  sun.shadow.camera.far = SHADOW_RANGE_M;
  keepNearShadowSharp(sun.shadow);
  const fill = new THREE.HemisphereLight(DAY.hemiSky, DAY.hemiGround, DAY.hemiIntensity);

  const sky = buildSky(tones);
  // Le ciel des cabines suit celui du parcours (et donc la caméra) : masqué hors trajet.
  const cosmos = buildCosmicSky(tones);
  sky.add(cosmos.mesh);
  const backdrop = DAY.horizon.clone();
  scene.background = backdrop;
  // Brume de la couleur de l'horizon : elle bleuit les plans lointains, qui se fondent dans le bas du ciel.
  const fog = new THREE.FogExp2(DAY.horizon.getHex(), DAY.fogDensity);
  const horizon = DAY.horizon.clone(); // l'horizon de l'ambiance, avant la brume d'hiver
  scene.fog = fog;
  const marieSpot = layout.network.landmarks.find((l) => l.kind === 'marie');
  const marie =
    womanAssets && marieSpot ? buildMarie(layout, womanAssets, layout.network.edges.get(marieSpot.edge)!, marieSpot.s) : undefined;
  if (marie) group.add(marie.group);
  const richardSpot = layout.network.landmarks.find((l) => l.kind === 'richard');
  const richard =
    assets && richardSpot ? buildRichard(layout, assets, layout.network.edges.get(richardSpot.edge)!, richardSpot.s) : undefined;
  if (richard) group.add(richard.group);

  scene.add(group, sky, sun, fill);
  let lastRider: { x: number; z: number } | undefined;
  let filling = false;
  let rideSpeed = 0;
  let cabinPose: CabinPose | undefined;
  // L'ambiance du parcours, et la force du ciel cosmique du trajet en cabine qui la recouvre.
  let mood: Ambiance = DAY;
  let veil = 0;
  const mixed = blendAmbiance(DAY, COSMIC, 0);
  const light = (a: Ambiance) => {
    tones.apply(a);
    sun.color.set(a.sunColor);
    sun.intensity = a.sunIntensity;
    sun.position.copy(a.sunDirection);
    fill.color.set(a.hemiSky);
    fill.groundColor.set(a.hemiGround);
    fill.intensity = a.hemiIntensity;
    fog.color.copy(a.horizon);
    fog.density = a.fogDensity;
    backdrop.copy(a.horizon);
    horizon.copy(a.horizon);
  };
  return {
    group,
    sky,
    sun,
    setAmbiance(a) {
      mood = a;
      light(veil ? blendAmbiance(mood, COSMIC, veil, mixed) : mood);
    },
    weather(camera, mood) {
      if (!snowfall) return;
      const k = snowIntensity(winter.at(camera.x, camera.z), mood);
      snowfall.update(camera, k);
      // Une brume d'hiver, plus blanche, mais lumineuse : le ciel reste bleu au-dessus.
      fog.color.copy(horizon).lerp(PALETTE.snowLit, WINTER_HAZE * k);
      backdrop.copy(fog.color);
    },
    get snowing() {
      return snowfall?.mesh.visible ?? false;
    },
    prime(x, z) {
      near.update(x, z);
      details.update(x, z);
      parked.update(x, z);
      village.update(x, z);
      terrain.prime(x, z);
      houses.update(terrain);
      decor.prime(x, z);
      christmas?.update(x, z);
      raceDay?.update(x, z);
    },
    *primeSteps(x, z, nearOnly = false) {
      // Avant la précompilation des shaders : sinon elle prépare le décor de Noël de tout le réseau.
      christmas?.update(x, z);
      raceDay?.update(x, z);
      near.update(x, z);
      details.update(x, z);
      parked.update(x, z);
      village.update(x, z);
      yield* terrain.primeSteps(x, z, nearOnly ? NEAR_TERRAIN_M : Infinity);
      houses.update(terrain);
      yield* decor.primeSteps(x, z, nearOnly ? NEAR_DECOR_M : Infinity);
    },
    *fillSteps(x, z) {
      filling = true;
      try {
        yield* terrain.primeSteps(x, z);
        yield* decor.primeSteps(x, z);
      } finally {
        filling = false;
      }
    },
    update(dtS, rider) {
      if (rider) lastRider = { x: rider.x, z: rider.z };
      if (rider) near.update(rider.x, rider.z);
      if (rider) details.update(rider.x, rider.z);
      if (rider) parked.update(rider.x, rider.z);
      if (rider) village.update(rider.x, rider.z);
      if (rider && !filling) {
        terrain.advance(rider.x, rider.z, STREAM_SLICE_MS);
        decor.update(rider.x, rider.z);
      }
      houses.update(terrain);
      marie?.update(dtS, rider);
      richard?.update(dtS, rider);
      clouds.rotation.y += dtS * CLOUD_DRIFT_RAD_S;
      places.update(dtS);
      cosmos.update(dtS);
      skyRoad.update(dtS, rideSpeed, cabinPose, rider);
      cableCar.update(dtS, cabinPose?.cable ? cabinPose : undefined, rider);
      if (rider) christmas?.update(rider.x, rider.z);
      if (rider) raceDay?.update(rider.x, rider.z);
    },
    placeCabins(rider) {
      skyRoad.update(0, 0, undefined, rider);
      cableCar.update(0, undefined, rider);
    },
    setVelodromeLaps: (n) => places.setVelodromeLaps(n),
    setShadows: (level) => setSunShadowLevel(sun.shadow, level, opts.shadowMapSize),
    setRide(speedMs, cabin) {
      rideSpeed = speedMs;
      // En cabine, la nuit tombe puis le jour revient : la lumière, la brume et les nuages suivent le ciel.
      const k = cabin ? cosmicVeil(cabin.progress) : 0;
      if (Math.abs(k - veil) > 0.002 || (k === 0) !== (veil === 0)) {
        veil = k;
        light(veil ? blendAmbiance(mood, COSMIC, veil, mixed) : mood);
      }
      cosmos.set(veil, cabin?.line ?? 0);
      // En pleine nuit, des nuages sombres passeraient pour des rochers devant les étoiles.
      clouds.visible = veil < 0.9;
      // Le ciel cosmique le cache entièrement : le dessiner dessous serait du travail perdu (ses enfants restent dessinés).
      (sky.material as THREE.Material).visible = veil === 0;
      // Dans la cabine du téléphérique ou sur celle de l'ascenseur : chacun ne bouge que la sienne.
      cabinPose = cabin;
    },
    decorCounts: () => decor.counts(),
    stats: () => ({ chunks: terrain.chunkCount, decorInstances: decor.instanceCount, coarseNearRoad: lastRider ? terrain.coarseNear(lastRider.x, lastRider.z, 300) : 0 }),
  };
}
