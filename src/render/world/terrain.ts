import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, color, float, length, mix, normalFlat, positionView, smoothstep as fade, step, vec3 } from 'three/tsl';
import { drain, type Steps } from '../../shared/util/background';
import { fbm, smoothstep } from '../core/noise';
import { cliffGround, cloudShade, distantFacets, FACET_FADE_M, meadowBase, meadowRelief, rockFreeNy, WALL_MARK_MIN } from '../core/shade';
import { PALETTE } from '../core/palette';
import type Node from 'three/src/nodes/core/Node.js';
import { FAR_COLOR, farReliefMaterial, farTone } from './far-relief';
import { meadowWear, snowTexture, turfShare } from './ground-wear';
import { mountainTone } from './mountain-tone';
import { coverWithSnow } from './snow-cover';
import type { WinterMask } from './winter';
import { groupByRockSteps, wallVerticesSteps } from './rock-walls';
import { CLIFF_NORMAL_Y, forestCover, rockiness, treelineFactor } from './vegetation';
import { FAR_MARGIN_M, ROAD_INFLUENCE_M, URBAN_GONE_M, type RoadHit, type WaterHit, type WorldLayout } from './world-layout';

/** Côté d'un morceau de terrain, en m. */
export const CHUNK_M = 128;
/** Maille près d'une route (on la voit de près) et ailleurs, en m. */
const NEAR_CELL_M = 4;
export const FAR_CELL_M = 16;
/** Maille du relief lointain, qui couvre tout le réseau, en m. */
const BACKDROP_CELL_M = 96;
/** Le relief lointain est posé plus bas que les morceaux, pour ne jamais scintiller avec eux, en m. */
const BACKDROP_DROP_M = 5;
/** Le maillage d'un triangle nul qui tient le pré et la roche prêts avant la première image. */
export const WARM_GROUND = 'préparation du sol';
/** Jupe sous les bords d'un morceau : elle cache les fissures entre deux mailles différentes, en m. */
const SKIRT_M = 6;
/**
 * Côté d'une tuile de morceaux grossiers, en morceaux : les morceaux en maille de 16 m (113 sommets chacun, une trentaine
 * dans le champ à la fois, un appel de dessin chacun) se dessinent par tuiles de 4 × 4, à 512 m.
 */
const TILE_CHUNKS = 4;
/**
 * Côté d'une tuile de morceaux fins, en morceaux : ils pèsent 1 217 sommets chacun, une tuile plus large coûterait trop à
 * refaire à chaque morceau qui vient ou part (256 m : quatre morceaux au plus).
 */
const FINE_TILE_CHUNKS = 2;
/** Ajouté à la clé d'une tuile de morceaux fins : les deux sortes de tuiles ne se confondent pas. */
const FINE_TILE_KEY = 8192 * 8192;
/** Rayon de morceaux gardés autour du cycliste, en m. */
export const TERRAIN_RADIUS_M = 1500;

export const chunkKey = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

const scratch: RoadHit = { dist: Infinity, alt: 0, edge: -1, s: 0 };
const tint = new THREE.Color();
const distant = new THREE.Color();
const water: WaterHit = { sd: Infinity, level: 0, beach: 0 };
const litter: RoadHit = { dist: Infinity, alt: 0, edge: -1, s: 0 };

/** Force du modelé des prés (`meadowRelief`) dans le pays inventé ; 1 dans une vraie montagne. */
const MEADOW_RELIEF_HOME = 0.6;

/**
 * La neige en ville, en hiver : des plaques irrégulières (au plus `CITY_SNOW` de neige) sur le sol de la ville, au-delà
 * des trottoirs ; les rues et les trottoirs restent déneigés. Écart à la route où elle commence, puis où elle est entière, en m.
 */
const CITY_SNOW = 0.75;
const CITY_SNOW_FROM_M = 9;
const CITY_SNOW_FULL_M = 18;

/** Ce que `groundColor` a vu du dernier sommet : sa part de ville et son écart à la route (la neige en ville en dépend). */
const lastGround = { urban: 0, roadDist: Infinity };

/** Part du sol qui garde la neige, en hiver : le pré (`turf`), et des plaques de neige en ville. */
function snowBed(turf: number, urban: number, roadDist: number, x: number, z: number): number {
  if (urban <= 0) return turf;
  const patches = smoothstep(-0.4, 0.15, fbm(x * 0.045 + 13, z * 0.045 - 7, 2));
  return turf + (1 - turf) * CITY_SNOW * urban * patches * smoothstep(CITY_SNOW_FROM_M, CITY_SNOW_FULL_M, roadDist);
}

/** Part de sol de forêt mêlée à la prairie sous un couvert complet. */
const FOREST_TINT = 0.6;

/**
 * Couleur du sol : prairie, sol de forêt, rocaille en altitude, roche sur les pentes raides (`ny` : normale verticale).
 * Dans une vraie montagne, la roche n'est pas peinte ici mais par le matériau, pixel par pixel (`cliffRock`).
 * `far` reçoit la couleur du même point vu de loin (`mountainTone`), avec le trottoir et la grève.
 */
function groundColor(layout: WorldLayout, x: number, z: number, y: number, ny: number, farNy: number, out: Float32Array, far: Float32Array, k: number): number {
  // Prairie par grandes plaques claires et sombres, et de l'herbe sèche par endroits.
  tint.copy(PALETTE.grassDark).lerp(PALETTE.grassLight, smoothstep(-0.4, 0.4, fbm(x * 0.008, z * 0.008)));
  tint.lerp(PALETTE.grassDry, 0.3 * smoothstep(0.15, 0.6, fbm(x * 0.0031 + 40, z * 0.0031 - 17, 2)));
  const alt = layout.ecoAlt(layout.altitudeOf(y, x, z), x, z); // étage de végétation
  const wild = layout.realWeight(x, z);
  const woods = forestCover(x, z, wild);
  const trees = woods * treelineFactor(alt);
  mountainTone({ x, z, eco: alt, ny: farNy, woods, wild, fall: layout.fallAt(x, z) }, distant);
  // Dans une vraie montagne, la forêt tient les versants raides : son sol y est plus sombre, sans herbe sèche.
  tint.lerp(PALETTE.forestFloor, (FOREST_TINT + 0.12 * wild) * trees);
  const scree = smoothstep(240, 330, alt + 20 * fbm(x * 0.01, z * 0.01));
  tint.lerp(PALETTE.alpage, 0.85 * scree); // l'herbe rase des alpages, la même que sur les versants vus de loin
  const rock = rockiness(ny) * (1 - wild);
  tint.lerp(PALETTE.cliff, rock);
  let urban = 0;
  lastGround.urban = 0;
  // Feuilles tombées au pied des érables, le long de la route.
  if (layout.hasGroves && layout.roadDistanceAt(x, z) < 120) {
    const autumn = layout.autumnAt(layout.nearestRoad(x, z, litter));
    if (autumn > 0) tint.lerp(PALETTE.leafLitter, 0.25 * autumn * Math.exp(-litter.dist / 28));
  }
  // En ville, le sol est un trottoir, pas un pré (`WorldLayout.urbanAt`).
  if (layout.hasCity && layout.roadDistanceAt(x, z) < URBAN_GONE_M) {
    urban = layout.urbanAt(layout.nearestRoad(x, z, litter));
    if (urban > 0) {
      tint.lerp(PALETTE.pavement, 0.95 * urban);
      distant.lerp(PALETTE.pavement, 0.95 * urban);
    }
    lastGround.urban = urban;
    lastGround.roadDist = litter.dist;
  }
  // Autour d'un lac : une grève de sable, puis le fond sous la surface.
  const sd = layout.waterAt(x, z, water).sd;
  const shore = sd < 16 ? 1 - smoothstep(0.3 * water.beach, 1.15 * water.beach, sd) : 0;
  if (sd < 16) {
    tint.lerp(PALETTE.sand, 0.8 * shore).lerp(PALETTE.lakeBed, 1 - smoothstep(-6, 2, sd));
    distant.lerp(PALETTE.sand, 0.8 * shore).lerp(PALETTE.lakeBed, 1 - smoothstep(-6, 2, sd));
  }
  far[k] = distant.r;
  far[k + 1] = distant.g;
  far[k + 2] = distant.b;
  // Le sable du bas-côté est une bande posée sur la route (`world.ts`) : un bord net, qu'une maille de 4 m ne donnerait pas.
  out[k] = tint.r;
  out[k + 1] = tint.g;
  out[k + 2] = tint.b;
  return turfShare({ rock, scree, urban, shore });
}

/**
 * Maillage régulier du relief sur le rectangle [x0, x0+w] × [z0, z0+h]. Les normales viennent du relief lui-même
 * (différences centrées, une rangée de plus de chaque côté) : aucune couture d'éclairage entre deux morceaux.
 * Par étapes, une rangée de sommets à la fois.
 */
/** Les hauteurs d'une grille de sol et ses talus entre deux lacets, par sommet (marge comprise) : ce que l'échantillonnage coûte. */
export interface SampledGrid {
  heights: Float32Array;
  between: Uint8Array;
}

/**
 * Les floats par sommet de la peinture d'un morceau : couleur (3), couleur lointaine (3), part de pré, roche, grand modelé (4),
 * puis ce que la neige en ville lit (part de ville, écart à la route).
 */
export const PAINT_STRIDE = 14;

/** Un morceau échantillonné : ses hauteurs et sa peinture par sommet, ce que le précalcul du départ écrit (`baked-start-terrain.ts`). */
export interface ChunkSample extends SampledGrid {
  paint: Float32Array;
}

function* gridMeshSteps(
  layout: WorldLayout,
  x0: number,
  z0: number,
  w: number,
  h: number,
  nx: number,
  nz: number,
  drop: number,
  skirt: boolean,
  /** Hauteur à l'image en (x, z) ; par défaut le sol. Le relief lointain passe un minorant (voir `Terrain`). */
  sample: (x: number, z: number) => number = (x, z) => layout.groundY(x, z, scratch),
  /** En hiver : la part du sol qui garde la neige, par sommet (attribut `snowBed`). */
  winter = false,
  /** Le relief lointain, qui n'est jamais vu de près : la seule couleur vue de loin, sans le détail du sol. */
  farOnly = false,
  /** Les hauteurs déjà échantillonnées (relues d'un fichier) ; vide, elle reçoit celles que cette grille calcule, et la peinture (sauf au relief lointain). */
  memo?: Partial<ChunkSample>,
): Steps<THREE.BufferGeometry> {
  const sx = w / nx;
  const sz = h / nz;
  const cols = nx + 3;
  const heights = new Float32Array(cols * (nz + 3));
  /** Talus entre deux branches de lacet, par sommet (voir `wallVertices`). */
  const between = new Uint8Array(cols * (nz + 3));
  if (memo?.heights?.length === heights.length && memo.between?.length === between.length) {
    heights.set(memo.heights);
    between.set(memo.between);
  } else {
    for (let b = -1; b <= nz + 1; b++) {
      yield;
      for (let a = -1; a <= nx + 1; a++) {
        const i = (b + 1) * cols + (a + 1);
        scratch.between = false;
        heights[i] = sample(x0 + a * sx, z0 + b * sz) - drop;
        between[i] = scratch.between ? 1 : 0;
      }
    }
    if (memo) {
      memo.heights = heights.slice();
      memo.between = between.slice();
    }
  }
  const at = (a: number, b: number) => heights[(b + 1) * cols + (a + 1)]!;

  const vertCount = (nx + 1) * (nz + 1);
  const ringCount = 2 * (nx + nz);
  const total = vertCount + (skirt ? ringCount : 0);
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const far = new Float32Array(total * 3);
  const wild = new Float32Array(total);
  const cut = new Float32Array(total);
  const turf = new Float32Array(total); // part de pré (`turfShare`)
  const bed = winter ? new Float32Array(total) : undefined; // part qui garde la neige (`snowBed`)
  // Grand modelé des prés, par sommet (`meadowBase`) : trop lent pour qu'on voie l'interpolation.
  const meadow = new Float32Array(total * 4);
  // La peinture relue (couleurs, pré, roche, grand modelé), ou celle que cette grille calcule pour la rendre.
  const painted = !farOnly && memo?.paint?.length === vertCount * PAINT_STRIDE ? memo.paint : undefined;
  const paintOut = !farOnly && memo && !painted ? new Float32Array(vertCount * PAINT_STRIDE) : undefined;
  for (let b = 0; b <= nz; b++) {
    yield;
    for (let a = 0; a <= nx; a++) {
      const v = b * (nx + 1) + a;
      const x = x0 + a * sx;
      const z = z0 + b * sz;
      const y = at(a, b);
      pos[v * 3] = x;
      pos[v * 3 + 1] = y;
      pos[v * 3 + 2] = z;
      let nxv = (at(a - 1, b) - at(a + 1, b)) / (2 * sx);
      let nzv = (at(a, b - 1) - at(a, b + 1)) / (2 * sz);
      const len = Math.hypot(nxv, 1, nzv);
      nxv /= len;
      nzv /= len;
      nor[v * 3] = nxv;
      nor[v * 3 + 1] = 1 / len;
      nor[v * 3 + 2] = nzv;
      if (painted) {
        const k = v * PAINT_STRIDE;
        col.set(painted.subarray(k, k + 3), v * 3);
        far.set(painted.subarray(k + 3, k + 6), v * 3);
        turf[v] = painted[k + 6]!;
        wild[v] = painted[k + 7]!;
        meadow.set(painted.subarray(k + 8, k + 12), v * 4);
        if (bed) bed[v] = snowBed(turf[v]!, painted[k + 12]!, painted[k + 13]!, x, z);
      } else {
        turf[v] = groundColor(layout, x, z, y + drop, drop > 0 ? 1 : 1 / len, 1 / len, col, far, v * 3);
        wild[v] = layout.realWeight(x, z);
        if (!farOnly) meadowBase(x, y, z, meadow, v * 4);
        if (paintOut) {
          const k = v * PAINT_STRIDE;
          paintOut.set(col.subarray(v * 3, v * 3 + 3), k);
          paintOut.set(far.subarray(v * 3, v * 3 + 3), k + 3);
          paintOut[k + 6] = turf[v]!;
          paintOut[k + 7] = wild[v]!;
          paintOut.set(meadow.subarray(v * 4, v * 4 + 4), k + 8);
          paintOut[k + 12] = lastGround.urban;
          paintOut[k + 13] = lastGround.urban > 0 ? lastGround.roadDist : 0;
        }
        if (bed) bed[v] = snowBed(turf[v]!, lastGround.urban, lastGround.roadDist, x, z);
      }
      cut[v] = between[(b + 1) * cols + (a + 1)]!;
    }
  }

  if (paintOut) memo!.paint = paintOut;

  // Parois de roche franche, par sommet (voir `wallVertices`) ; la jupe reprend la valeur de son sommet.
  const wall = new Float32Array(total);
  if (!farOnly) wall.set(yield* wallVerticesSteps(pos, nx, nz, cut));

  // L'index à sa taille exacte, écrit tel quel : des centaines de milliers de nombres poussés dans un tableau, puis recopiés,
  // coûtaient une dizaine de ms d'une traite au relief lointain.
  const idx = new Uint32Array(6 * nx * nz + (skirt ? 12 * ringCount : 0));
  let n = 0;
  for (let b = 0; b < nz; b++) {
    if (b % 32 === 31) yield;
    for (let a = 0; a < nx; a++) {
      const v00 = b * (nx + 1) + a;
      const v10 = v00 + 1;
      const v01 = v00 + (nx + 1);
      const v11 = v01 + 1;
      idx.set([v00, v01, v10, v10, v01, v11], n); // faces vers le haut
      n += 6;
    }
  }

  if (skirt) {
    // Le tour du morceau, dans l'ordre : bas, droite, haut, gauche.
    const ring: number[] = [];
    for (let a = 0; a <= nx; a++) ring.push(a);
    for (let b = 1; b <= nz; b++) ring.push(b * (nx + 1) + nx);
    for (let a = nx - 1; a >= 0; a--) ring.push(nz * (nx + 1) + a);
    for (let b = nz - 1; b >= 1; b--) ring.push(b * (nx + 1));
    ring.forEach((v, k) => {
      const s = vertCount + k;
      pos[s * 3] = pos[v * 3]!;
      pos[s * 3 + 1] = pos[v * 3 + 1]! - SKIRT_M;
      pos[s * 3 + 2] = pos[v * 3 + 2]!;
      nor.set([nor[v * 3]!, nor[v * 3 + 1]!, nor[v * 3 + 2]!], s * 3);
      col.set([col[v * 3]!, col[v * 3 + 1]!, col[v * 3 + 2]!], s * 3);
      far.set([far[v * 3]!, far[v * 3 + 1]!, far[v * 3 + 2]!], s * 3);
      wild[s] = wild[v]!;
      turf[s] = turf[v]!;
      if (bed) bed[s] = bed[v]!;
      wall[s] = wall[v]!;
      meadow.copyWithin(s * 4, v * 4, v * 4 + 4);
    });
    for (let k = 0; k < ring.length; k++) {
      const k2 = (k + 1) % ring.length;
      const a = ring[k]!;
      const b = ring[k2]!;
      const sa = vertCount + k;
      const sb = vertCount + k2;
      idx.set([a, b, sb, a, sb, sa, a, sb, b, a, sa, sb], n); // les deux faces : la jupe se voit de l'extérieur du morceau
      n += 12;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute(FAR_COLOR, new THREE.BufferAttribute(far, 3));
  if (!farOnly) {
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('wild', new THREE.BufferAttribute(wild, 1));
    g.setAttribute('wall', new THREE.BufferAttribute(wall, 1));
    g.setAttribute('meadow', new THREE.BufferAttribute(meadow, 4));
    g.setAttribute('turf', new THREE.BufferAttribute(turf, 1));
  }
  if (bed) g.setAttribute('snowBed', new THREE.BufferAttribute(bed, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = boundingSphereOf(pos);
  return g;
}

/**
 * La sphère englobante d'un tableau de sommets, comme `computeBoundingSphere` (centre de la boîte, rayon jusqu'au sommet le
 * plus loin) mais sur le tableau brut : 12 ms pour les 72 000 sommets du relief lointain, 1 ms ici.
 */
function boundingSphereOf(pos: Float32Array): THREE.Sphere {
  let x0 = Infinity;
  let y0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]!;
    const y = pos[i + 1]!;
    const z = pos[i + 2]!;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const center = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  let far = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const dx = pos[i]! - center.x;
    const dy = pos[i + 1]! - center.y;
    const dz = pos[i + 2]! - center.z;
    far = Math.max(far, dx * dx + dy * dy + dz * dz);
  }
  return new THREE.Sphere(center, Math.sqrt(far));
}

interface Chunk {
  mesh: THREE.Mesh;
  /** Maille fine (4 m) ou grossière (16 m). */
  fine: boolean;
}

/**
 * Rangs de dessin des deux sols qui couvrent tout le réseau, après les objets ordinaires (0) : le relief lointain, puis
 * le sol de fond, qui est dessous. three.js classe les objets sur le centre de leur sphère englobante ; le leur est au
 * milieu du réseau, à des kilomètres : dès qu'on lui tourne le dos (la route de Montréal), ils passaient pour les plus
 * proches, coloriaient tout le sol en premier, et le vrai sol le recoloriait par-dessus (`docs/performance.md`).
 */
export const BACKDROP_RENDER_ORDER = 0.5;
export const GROUND_PLANE_RENDER_ORDER = 0.6;

/** Au-delà de cette distance au cycliste, un morceau passe en maille grossière ; en deçà de `FINE_IN_M` il repasse en fine. */
const FINE_OUT_M = 650;
const FINE_IN_M = 520;
/** Le cycliste doit avoir avancé de cette distance pour qu'on réexamine les morceaux, en m. */
const MOVE_STEP_M = 16;

/**
 * Relief de la zone, en deux couches. Un relief lointain grossier couvre tout le réseau, posé un peu plus bas. Par-dessus,
 * des morceaux de 128 m se construisent autour du cycliste : maille de 4 m le long des routes et près de lui (là où on
 * regarde), 16 m ailleurs.
 *
 * Le relief lointain a la matière commune de l'horizon (`far-relief.ts`) : couleur par sommet, sans détail au pixel.
 * Les morceaux ne prennent le matériau à roche que sur les triangles qui peuvent en montrer, les parois et les pentes
 * raides des vraies montagnes (`groupByRock`) ; le reste a le même pré sans elle. Ses bruits se calculent à
 * chaque pixel, même là où il n'en sort aucune roche : sur un GPU intégré, ils coûtaient la moitié de l'image à
 * Mont-Tremblant et à l'Alpe d'Huez.
 *
 * Les morceaux qui portent de la roche gardent chacun leur maillage. Ceux qui n'ont que le pré se dessinent par tuiles
 * (`TILE_CHUNKS` en maille grossière, `FINE_TILE_CHUNKS` en maille fine) : une trentaine d'appels de dessin dans le champ
 * devenaient une dizaine, et les morceaux fins le long de la route, une dizaine, la moitié. Chaque changement refait la tuile en un maillage neuf (`flushTiles`) : les ranger dans un seul objet
 * qu'on réécrit (`BatchedMesh`) économise aussi des appels, mais écrit un tampon que le GPU lit encore : mesuré sur un GPU
 * intégré Intel, chaque remplacement figeait l'image de 100 à 600 ms (`tools/perf/`, 28 novembre 2026).
 */
export class Terrain {
  readonly group = new THREE.Group();
  private readonly chunks = new Map<number, Chunk>();
  /** Les morceaux grossiers réunis, par tuile (`tileKey`) ; ceux dont la tuile a changé sont à refaire (`flushTiles`). */
  private readonly tiles = new Map<number, THREE.Object3D>();
  private readonly staleTiles = new Set<number>();
  private readonly corridors = new Map<number, boolean>();
  private readonly meadowMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  private readonly rockMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  private lastX = Infinity;
  private lastZ = Infinity;
  private pending = true;
  /** Les hauteurs du relief lointain, échantillonnées ou relues : ce que le précalcul écrit (`baked-terrain.ts`). */
  readonly backdropGrid: Partial<SampledGrid> = {};
  /** Les morceaux échantillonnés d'avance (relus d'un fichier : `useSamples`), ou ceux que le précalcul note (`recordSamples`). */
  private samples?: Map<number, Partial<ChunkSample>>;
  private recording = false;
  /** Change à chaque morceau posé ou retiré : ce qui suit le sol dessiné sait quand se remettre à jour. */
  revision = 0;

  /** Le sol est-il dessiné par un morceau en (x, z), et non par le seul relief lointain, posé plus bas ? */
  covers(x: number, z: number): boolean {
    return this.chunks.has(chunkKey(Math.floor(x / CHUNK_M), Math.floor(z / CHUNK_M)));
  }

  /** Le relief, construit par étapes (le relief lointain, une rangée à la fois) : à dérouler avec `Background.run`. */
  static *build(layout: WorldLayout, radiusM = TERRAIN_RADIUS_M, winter?: WinterMask, known?: SampledGrid): Steps<Terrain> {
    const terrain = new Terrain(layout, radiusM, winter);
    if (known) Object.assign(terrain.backdropGrid, known);
    yield* terrain.backdropSteps();
    return terrain;
  }

  private constructor(private readonly layout: WorldLayout, private readonly radiusM = TERRAIN_RADIUS_M, private readonly winter?: WinterMask) {
    // La couleur des sommets, modelée au pixel (bosses, creux, croupes plus sèches ; le grand modelé vient des sommets,
    // `meadow`), et la roche des vraies montagnes par-dessus (dessinée au pixel, éclairée à facettes) ; le tout sous les
    // ombres de nuages qui glissent sur le sol.
    const wild = attribute('wild', 'float');
    const relief = meadowRelief(mix(float(MEADOW_RELIEF_HOME), float(1), wild), attribute('meadow', 'vec4'));
    const tone = mix(attribute('color', 'vec3'), color(PALETTE.grassDry), relief.dry).mul(relief.shade);
    // La matière du pré (brins, terre, trèfle, fleurs), lue dans sa tuile peinte.
    const meadow = meadowWear(tone, attribute('turf', 'float'));
    // Au loin, le détail du pré s'efface devant la couleur vue de loin, là même où le relief passe aux facettes : passé
    // `FACET_FADE_M.to`, un morceau est peint comme le relief lointain qui prend la suite au bord du rayon construit. La
    // roche des parois, elle, reste dessinée par-dessus à toute distance (ses bancs se fondent d'eux-mêmes).
    const distantShare = fade(FACET_FADE_M.from, FACET_FADE_M.to, length(positionView));
    const grass = mix(meadow, farTone(), distantShare);
    const ground = cliffGround(grass, wild, attribute('wall', 'float'), CLIFF_NORMAL_Y, {
      dark: PALETTE.cliffDark,
      mid: PALETTE.cliff,
      light: PALETTE.cliffLight,
      scree: PALETTE.scree,
    });
    this.rockMaterial.colorNode = vec3(ground.xyz.mul(cloudShade())) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['colorNode']>;
    this.rockMaterial.normalNode = distantFacets(mix(relief.normal, normalFlat, step(0.5, ground.w))) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['normalNode']>;
    // Le même pré sans la roche : exactement ce que rend le matériau à roche là où elle est nulle.
    this.meadowMaterial.colorNode = vec3(grass.mul(cloudShade())) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['colorNode']>;
    this.meadowMaterial.normalNode = distantFacets(relief.normal) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['normalNode']>;
    // En hiver (Montréal, Mont-Tremblant) : de la neige tassée sur le pré à plat et par plaques en ville (`snowBed`) ;
    // ni sur les trottoirs, ni sur la grève, ni sur la roche des parois.
    if (winter?.active) {
      const snow = snowTexture();
      for (const m of [this.meadowMaterial, this.rockMaterial]) {
        coverWithSnow(m, winter, { flat: [CLIFF_NORMAL_Y, 0.8], amount: attribute('snowBed', 'float').mul(snow.cover) as unknown as Node<'float'>, grain: snow.grain });
      }
    }
  }

  /** Relief lointain grossier sous tout le réseau. */
  private *backdropSteps(): Steps {
    const layout = this.layout;
    const b = layout.bounds;
    const pad = FAR_MARGIN_M;
    const w = b.maxX - b.minX + 2 * pad;
    const h = b.maxZ - b.minZ + 2 * pad;
    const nx = Math.ceil(w / BACKDROP_CELL_M);
    const nz = Math.ceil(h / BACKDROP_CELL_M);
    // Une grille de 96 m interpolée en ligne droite passerait au-dessus de l'entaille d'une route dans un versant et la
    // recouvrirait. Chaque sommet prend donc le minimum du sol sur son voisinage (±48 m) : le relief lointain reste un
    // minorant, caché sous les morceaux proches.
    const half = BACKDROP_CELL_M / 2;
    const lowest = (x: number, z: number) => {
      // Loin de toute route il n'y a pas d'entaille à préserver : le vrai sol, sinon les sommets du relief propre
      // grandiraient d'un coup quand les morceaux proches les remplacent.
      if (layout.roadDistanceAt(x, z) > ROAD_INFLUENCE_M + BACKDROP_CELL_M) return layout.groundY(x, z, scratch);
      let m = Infinity;
      for (const dx of [-half, 0, half]) for (const dz of [-half, 0, half]) m = Math.min(m, layout.groundY(x + dx, z + dz, scratch));
      return m;
    };
    const winter = this.winter?.active ?? false;
    const geometry = yield* gridMeshSteps(layout, b.minX - pad, b.minZ - pad, w, h, nx, nz, BACKDROP_DROP_M, false, lowest, winter, true, this.backdropGrid);
    const snow = winter ? { flat: [CLIFF_NORMAL_Y, 0.8] as const, amount: attribute('snowBed', 'float') as unknown as Node<'float'> } : undefined;
    const far = new THREE.Mesh(geometry, farReliefMaterial(this.winter, snow));
    far.renderOrder = BACKDROP_RENDER_ORDER;
    far.frustumCulled = false;
    this.group.add(far, this.warmGround());
  }

  /**
   * Le pré et la roche, prêts avant la première image : les shaders précompilés sont ceux de ce qui se dessine, et sans
   * une paroi au départ, la première rencontrée compilerait le sien en pleine sortie (2 s figées sur un GPU intégré).
   * Un triangle nul par matière, avec les attributs d'un morceau : rien à colorier.
   */
  private warmGround(): THREE.Mesh {
    const geometry = drain(gridMeshSteps(this.layout, 0, 0, FAR_CELL_M, FAR_CELL_M, 1, 1, 0, false, () => 0, this.winter?.active ?? false));
    geometry.setIndex([0, 0, 0, 0, 0, 0]);
    geometry.addGroup(0, 3, 0);
    geometry.addGroup(3, 3, 1);
    const mesh = new THREE.Mesh(geometry, [this.meadowMaterial, this.rockMaterial]);
    mesh.name = WARM_GROUND;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = BACKDROP_RENDER_ORDER;
    // Une fois dessiné, ses programmes sont construits : il ne coûte plus d'appel de dessin.
    mesh.onAfterRender = () => {
      mesh.visible = false;
    };
    return mesh;
  }

  /** Un maillage du sol : le pré, et le matériau à roche sur les seuls triangles qui peuvent en montrer. */
  private groundMesh(geometry: THREE.BufferGeometry): THREE.Mesh {
    return drain(this.groundMeshSteps(geometry));
  }

  private *groundMeshSteps(geometry: THREE.BufferGeometry): Steps<THREE.Mesh> {
    const bare = yield* groupByRockSteps(geometry, rockFreeNy(CLIFF_NORMAL_Y), WALL_MARK_MIN);
    const count = geometry.getIndex()!.count;
    const material = bare === count ? this.meadowMaterial : bare === 0 ? this.rockMaterial : [this.meadowMaterial, this.rockMaterial];
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    return mesh;
  }


  /** Une route passe-t-elle assez près de ce morceau pour qu'on le voie de près ? Calculé une fois par morceau. */
  private isCorridor(i: number, j: number): boolean {
    const key = chunkKey(i, j);
    let c = this.corridors.get(key);
    if (c === undefined) {
      c = this.layout.nearestRoad((i + 0.5) * CHUNK_M, (j + 0.5) * CHUNK_M, scratch).dist < ROAD_INFLUENCE_M;
      this.corridors.set(key, c);
    }
    return c;
  }

  /** Les morceaux déjà échantillonnés (le départ d'une course, relu d'un fichier) : ils ne se recalculent pas. Chacun sert une fois. */
  useSamples(samples: ReadonlyMap<number, ChunkSample>) {
    this.samples = new Map(samples);
  }

  /** Note, pour le précalcul, ce que chaque morceau construit a échantillonné ; la carte rendue se remplit à la construction. */
  recordSamples(): Map<number, ChunkSample> {
    this.recording = true;
    this.samples = new Map();
    return this.samples as Map<number, ChunkSample>;
  }

  private *build(i: number, j: number, fine: boolean): Steps<Chunk> {
    const x0 = i * CHUNK_M;
    const z0 = j * CHUNK_M;
    const n = CHUNK_M / (fine ? NEAR_CELL_M : FAR_CELL_M);
    const sampleKey = chunkKey(i, j) * 2 + (fine ? 1 : 0);
    const known = this.samples?.get(sampleKey);
    const memo = known ?? (this.recording ? {} : undefined);
    const geometry = yield* gridMeshSteps(this.layout, x0, z0, CHUNK_M, CHUNK_M, n, n, 0, true, undefined, this.winter?.active ?? false, false, memo);
    if (known && !this.recording) this.samples!.delete(sampleKey);
    else if (memo && !known) this.samples!.set(sampleKey, memo);
    const mesh = this.groundMesh(geometry);
    return { mesh, fine };
  }

  /**
   * Un morceau qui n'a que le pré se dessine avec ses voisins de même maille (`flushTiles`) ; les autres (roche sur
   * certains triangles : deux matériaux) gardent leur maillage.
   */
  private tiled(chunk: Chunk): boolean {
    return chunk.mesh.material === this.meadowMaterial;
  }

  private tileKey(i: number, j: number, fine: boolean): number {
    const side = fine ? FINE_TILE_CHUNKS : TILE_CHUNKS;
    return chunkKey(Math.floor(i / side), Math.floor(j / side)) + (fine ? FINE_TILE_KEY : 0);
  }

  /** Le morceau (i, j) entre dans le décor : seul, ou dans sa tuile, à refaire. */
  private install(i: number, j: number, chunk: Chunk) {
    if (this.tiled(chunk)) this.staleTiles.add(this.tileKey(i, j, chunk.fine));
    else this.group.add(chunk.mesh);
  }

  /** Le morceau (i, j) quitte le décor. */
  private drop(i: number, j: number, chunk: Chunk) {
    if (this.tiled(chunk)) this.staleTiles.add(this.tileKey(i, j, chunk.fine));
    else this.group.remove(chunk.mesh);
    chunk.mesh.geometry.dispose();
  }

  /**
   * Refait les tuiles dont un morceau est venu ou parti : un seul maillage par tuile, copie des morceaux grossiers qui y
   * sont. Un maillage neuf à chaque fois, jamais un tampon réécrit (le GPU le lit encore, voir plus haut). À appeler
   * avant de rendre la main : la tuile ancienne et le morceau neuf ne doivent pas se voir séparés.
   */
  private flushTiles() {
    for (const key of this.staleTiles) {
      const old = this.tiles.get(key);
      if (old) {
        this.group.remove(old);
        if ((old as THREE.Mesh).isMesh) (old as THREE.Mesh).geometry.dispose();
        this.tiles.delete(key);
      }
      const fine = key >= FINE_TILE_KEY;
      const side = fine ? FINE_TILE_CHUNKS : TILE_CHUNKS;
      const at = fine ? key - FINE_TILE_KEY : key;
      const ti = Math.floor(at / 8192) - 4096;
      const tj = (at % 8192) - 4096;
      const members: Chunk[] = [];
      for (let i = ti * side; i < (ti + 1) * side; i++) {
        for (let j = tj * side; j < (tj + 1) * side; j++) {
          const chunk = this.chunks.get(chunkKey(i, j));
          if (chunk && chunk.fine === fine && this.tiled(chunk)) members.push(chunk);
        }
      }
      if (!members.length) continue;
      const geometry = mergeGeometries(members.map((m) => m.mesh.geometry));
      let tile: THREE.Object3D;
      if (geometry) {
        const mesh = new THREE.Mesh(geometry, this.meadowMaterial);
        mesh.receiveShadow = true;
        tile = mesh;
      } else {
        // Attributs différents (ne devrait pas arriver) : plutôt chaque morceau à sa place que des trous dans le sol.
        tile = new THREE.Group().add(...members.map((m) => m.mesh));
      }
      this.group.add(tile);
      this.tiles.set(key, tile);
    }
    this.staleTiles.clear();
  }

  /**
   * Construit les morceaux manquants autour de (x, z), du plus proche au plus loin, change la maille de ceux qui
   * s'approchent ou s'éloignent, et retire les trop lointains. `budget` limite le nombre de constructions par appel :
   * pas d'à-coup à l'image. Renvoie vrai si l'ensemble a changé.
   */
  update(x: number, z: number, budget = 2): boolean {
    return drain(this.updateSteps(x, z, budget));
  }

  /** Reste-t-il des morceaux à construire (ou une construction en cours) ? */
  get pendingBuild(): boolean {
    return this.job !== undefined || this.pending;
  }

  /** Construction en cours, étalée sur plusieurs images par `advance`. */
  private job?: Steps<boolean>;

  /**
   * Comme `update`, mais sans jamais dépasser `sliceMs` par appel : un morceau fin coûte plusieurs dizaines de ms sur un
   * téléphone, et à 45 m/s il en faut un neuf toutes les 3 s, d'où un gel net de l'image. La construction reprend à
   * l'image suivante, là où elle s'est arrêtée.
   */
  advance(x: number, z: number, sliceMs: number): void {
    this.job ??= this.updateSteps(x, z, 1);
    const stop = performance.now() + sliceMs;
    do {
      if (this.job.next().done) {
        this.job = undefined;
        return;
      }
    } while (performance.now() < stop);
  }

  /** `update` par étapes, une rangée de sommets à la fois. `withinM` : ne construire que jusqu'à cette distance. */
  private *updateSteps(x: number, z: number, budget: number, withinM = this.radiusM): Steps<boolean> {
    if (!this.pending && Math.hypot(x - this.lastX, z - this.lastZ) < MOVE_STEP_M) return false;
    this.lastX = x;
    this.lastZ = z;
    const ci = Math.floor(x / CHUNK_M);
    const cj = Math.floor(z / CHUNK_M);
    const reach = Math.min(withinM, this.radiusM);
    const span = Math.ceil(reach / CHUNK_M) + 1;
    const want: { i: number; j: number; d: number }[] = [];
    for (let i = ci - span; i <= ci + span; i++) {
      for (let j = cj - span; j <= cj + span; j++) {
        const d = Math.hypot((i + 0.5) * CHUNK_M - x, (j + 0.5) * CHUNK_M - z);
        if (d <= reach) want.push({ i, j, d });
      }
    }
    want.sort((a, b) => a.d - b.d);
    let changed = false;
    let left = budget;
    this.pending = false;
    for (const c of want) {
      const key = chunkKey(c.i, c.j);
      const cur = this.chunks.get(key);
      // Maille fine le long d'une route et près du cycliste ; hystérésis entre `FINE_IN_M` et `FINE_OUT_M`.
      const near = this.isCorridor(c.i, c.j) && (cur?.fine ? c.d < FINE_OUT_M : c.d < FINE_IN_M);
      if (cur && cur.fine === near) continue;
      if (left <= 0) {
        this.pending = true;
        continue;
      }
      // On construit avant de retirer l'ancien : la construction s'étale sur plusieurs images, sans trou entre-temps.
      const built = yield* this.build(c.i, c.j, near);
      if (cur) this.drop(c.i, c.j, cur);
      this.chunks.set(key, built);
      this.install(c.i, c.j, built);
      this.flushTiles();
      this.revision++;
      left--;
      changed = true;
    }
    // Un peu d'hystérésis : un morceau à la limite ne se reconstruit pas à chaque pas.
    const keep = this.radiusM + 2 * CHUNK_M;
    for (const [key, chunk] of this.chunks) {
      const i = Math.floor(key / 8192) - 4096;
      const j = (key % 8192) - 4096;
      if (Math.hypot((i + 0.5) * CHUNK_M - x, (j + 0.5) * CHUNK_M - z) > keep) {
        this.chunks.delete(key);
        this.drop(i, j, chunk);
        this.revision++;
        changed = true;
      }
    }
    this.flushTiles();
    return changed;
  }

  /** Construit d'un coup tout ce qui entoure (x, z) : à l'ouverture de la vue, avant la première image. */
  prime(x: number, z: number) {
    drain(this.primeSteps(x, z));
  }

  /**
   * `prime` par étapes, un morceau à la fois. `withinM` : seulement les morceaux à moins de cette distance ; le reste
   * reste dû (`pending`) et se construit ensuite, par `update` ou par un nouveau `primeSteps` sans limite.
   */
  *primeSteps(x: number, z: number, withinM = this.radiusM): Steps {
    this.pending = true;
    while ((yield* this.updateSteps(x, z, 1, withinM)) || this.pending) yield;
    if (withinM < this.radiusM) this.pending = true;
  }

  get chunkCount(): number {
    return this.chunks.size;
  }

  /** Morceaux en maille fine. */
  get fineChunkCount(): number {
    let n = 0;
    for (const c of this.chunks.values()) if (c.fine) n++;
    return n;
  }

  /** Morceaux en maille grossière à moins de `withinM` de (x, z) : doit rester nul le long des routes proches. */
  coarseNear(x: number, z: number, withinM: number): number {
    let n = 0;
    for (const [key, c] of this.chunks) {
      const i = Math.floor(key / 8192) - 4096;
      const j = (key % 8192) - 4096;
      if (!c.fine && this.isCorridor(i, j) && Math.hypot((i + 0.5) * CHUNK_M - x, (j + 0.5) * CHUNK_M - z) < withinM) n++;
    }
    return n;
  }
}