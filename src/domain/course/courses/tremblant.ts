import { tr } from '../../../shared/i18n/tr';
import { regionToWorld, type CourseDef, type EdgeDef, type Landmark, type NodeDef, type RealRegion, type WaterDef } from '../network';
import { smoothAltitudes } from './alpe-dhuez';
import { undelta } from './alpe-dhuez-data';
import { REAL_LANDMARKS } from './landmarks-data';
import { placeLandmarks } from './real-landmarks';
import { TREMBLANT_LAKES, TREMBLANT_RIVERS } from './tremblant-water-data';
import { TREMBLANT_ROADS, type MeasuredRoad } from './tremblant-data';

/**
 * Le parcours vélo de l'IRONMAN 70.3 Mont-Tremblant, le vrai, dans le monde des Érables, à l'est de La Rive : de la
 * station, la montée Ryan, la 117 jusqu'à Labelle et retour, le crochet de Saint-Jovite, puis le chemin Duplessis jusqu'à
 * Lac-Supérieur et retour, 91 km. Tracé et altitudes réels (tools/routes/tremblant.mjs) à l'échelle 1 ; pour le
 * raccorder (docs/design/vraies-routes.md), il est **tourné de trois quarts de tour** (la 117 file vers l'est, à l'écart
 * des Érables) et **abaissé** pour que Saint-Jovite, le point le plus bas, soit à l'altitude de La Rive. Les panneaux, la
 * carte et le profil affichent ses vraies cotes (`datumM`).
 */

/**
 * Place des données (origine : la station) dans le monde des Érables, tournées de trois quarts de tour sans miroir :
 * leur sud devient l'ouest, et Saint-Jovite, au sud de la station, arrive à 3,4 km à l'est de La Rive.
 */
const PLACE: Pick<RealRegion, 'origin' | 'turns'> = { origin: [14622, 3377], turns: 3 };
/** Altitude de La Rive, où arrive la liaison : Saint-Jovite y est posé. */
const RIVE_ALT_M = 8;

/** Lissage des altitudes mesurées : ±3 points (±60 m), deux passes ; le relief LiDAR a la finesse d'un fossé ou d'un talus. */
const SMOOTH_HALF = 3;
const SMOOTH_PASSES = 2;

interface Road {
  plan: [number, number][];
  /** Altitudes réelles lissées, à intervalles égaux du premier point au dernier. */
  alts: number[];
  lengthM: number;
}

function measured(r: MeasuredRoad): Road {
  const zs = undelta(r.z);
  const plan = undelta(r.x).map((x, i) => regionToWorld(PLACE, x, zs[i]!));
  let lengthM = 0;
  for (let i = 1; i < plan.length; i++) lengthM += Math.hypot(plan[i]![0] - plan[i - 1]![0], plan[i]![1] - plan[i - 1]![1]);
  return { plan, alts: smoothAltitudes(undelta(r.alts), SMOOTH_HALF, SMOOTH_PASSES), lengthM };
}

const R = {
  station: measured(TREMBLANT_ROADS.station),
  ryan: measured(TREMBLANT_ROADS.ryan),
  route117: measured(TREMBLANT_ROADS.route117),
  jovite: measured(TREMBLANT_ROADS.jovite),
  duplessis: measured(TREMBLANT_ROADS.duplessis),
};
const first = (r: Road) => r.alts[0]!;
const last = (r: Road) => r.alts[r.alts.length - 1]!;
const mean = (...v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** Altitude réelle de Saint-Jovite, posée à celle de La Rive. */
export const TREMBLANT_DATUM_M = last(R.jovite) - RIVE_ALT_M;

const ID = {
  station: 'tremblant-station',
  ryan: 'tremblant-ryan',
  route117: 'tremblant-117',
  jovite: 'tremblant-jovite',
  duplessis: 'tremblant-duplessis',
  liaison: 'tremblant-liaison',
};

const at = (p: [number, number]) => ({ x: p[0], z: p[1] });
const node = (id: string, name: string, p: [number, number], realAlt: number, turnaround?: string): NodeDef => ({
  id,
  name,
  ...at(p),
  altitude: realAlt - TREMBLANT_DATUM_M,
  datumM: TREMBLANT_DATUM_M,
  ...(turnaround ? { turnaround } : {}),
});

const start = (r: Road) => r.plan[0]!;
const end = (r: Road) => r.plan[r.plan.length - 1]!;

export const TREMBLANT_NODES: NodeDef[] = [
  node('tremblant-station', 'Station Mont-Tremblant', start(R.station), first(R.station), ID.station),
  node('tremblant-voyageurs', 'Chemin des Voyageurs', start(R.ryan), mean(last(R.station), first(R.ryan), first(R.duplessis))),
  node('tremblant-echangeur', tr('Échangeur de la 117'), start(R.route117), mean(last(R.ryan), first(R.route117), first(R.jovite))),
  node('tremblant-labelle', 'Labelle', end(R.route117), last(R.route117), ID.route117),
  node('tremblant-saint-jovite', 'Saint-Jovite', end(R.jovite), last(R.jovite), ID.jovite),
  node('tremblant-lac-superieur', 'Lac-Supérieur', end(R.duplessis), last(R.duplessis), ID.duplessis),
];

/** Une route mesurée : tracé et profil réels, ses bouts aux nœuds (40 m de marge pour les bouts plats du réseau). */
function road(id: string, name: string, from: string, to: string, r: Road, maxGradePct?: number): EdgeDef {
  const n = r.alts.length - 1;
  return {
    id,
    name,
    from,
    to,
    plan: r.plan.slice(1, -1),
    profile: r.alts
      .map((alt, i): [number, number] => [i / n, Math.round((alt - TREMBLANT_DATUM_M) * 100) / 100])
      .filter(([f]) => f * r.lengthM > 40 && f * r.lengthM < r.lengthM - 40),
    datumM: TREMBLANT_DATUM_M,
    ...(maxGradePct ? { maxGradePct } : {}),
  };
}

export const TREMBLANT_EDGES: EdgeDef[] = [
  road(ID.station, 'Chemin des Voyageurs', 'tremblant-station', 'tremblant-voyageurs', R.station),
  road(ID.ryan, 'Montée Ryan', 'tremblant-voyageurs', 'tremblant-echangeur', R.ryan),
  road(ID.route117, 'Route 117', 'tremblant-echangeur', 'tremblant-labelle', R.route117),
  road(ID.jovite, 'Saint-Jovite', 'tremblant-echangeur', 'tremblant-saint-jovite', R.jovite),
  road(ID.duplessis, 'Chemin Duplessis', 'tremblant-voyageurs', 'tremblant-lac-superieur', R.duplessis),
  {
    // La liaison, inventée et plate : de La Rive à Saint-Jovite, dans le prolongement de la rue de Saint-Jovite.
    id: ID.liaison,
    name: 'Route des Laurentides',
    from: 'rive',
    to: 'tremblant-saint-jovite',
    plan: [[1650, 3100], [2500, 3200], [3500, 3150], [4250, 2900], [4580, 2550]],
    profile: [],
  },
];

export const TREMBLANT_COURSE: CourseDef = {
  id: 'tremblant',
  name: 'Mont-Tremblant 70.3',
  emoji: '🌲',
  description:
    tr('Le parcours vélo de l’IRONMAN 70.3 Mont-Tremblant : la 117 jusqu’à Labelle, Saint-Jovite, puis les bosses du chemin Duplessis. 91 km, trois demi-tours.'),
  tagline: tr('Laurentides · Automne'),
  winterTagline: tr('Laurentides · Hiver'),
  credit: tr('Tracé © les contributeurs d’OpenStreetMap (ODbL) · relief Ressources naturelles Canada (Licence du gouvernement ouvert – Canada).'),
  guide: [
    ID.station,
    ID.ryan,
    ID.route117,
    `-${ID.route117}`,
    ID.jovite,
    `-${ID.jovite}`,
    `-${ID.ryan}`,
    ID.duplessis,
    `-${ID.duplessis}`,
    `-${ID.station}`,
  ],
};

/**
 * Sites (la chapelle de la station, le monument Ironman et l'église de Saint-Jovite), panneaux d'entrée de commune et
 * allure des routes, relevés dans OpenStreetMap : la 117 en voie rapide de l'échangeur à la sortie de Labelle, avec ses
 * panneaux verts, le chemin Duplessis en route de campagne, Saint-Jovite et la station en rues de ville.
 */
export const TREMBLANT_LANDMARKS: Landmark[] = placeLandmarks(REAL_LANDMARKS.tremblant, PLACE, {
  station: { edge: ID.station, ...R.station },
  ryan: { edge: ID.ryan, ...R.ryan },
  route117: { edge: ID.route117, ...R.route117, signs: { ahead: ['117 Nord', 'Labelle'], behind: ['117 Sud', 'Mont-Tremblant'] } },
  jovite: { edge: ID.jovite, ...R.jovite },
  duplessis: { edge: ID.duplessis, ...R.duplessis },
});

/** Abscisse d'où le relief est tout réel (fin du fondu, `terrainFadeX`), plus la portée de la berge d'un lac. */
const LAKES_FROM_X = 4500 + 300;

/**
 * Les lacs autour des routes (lac Tremblant, lac Ouimet, lac Duhamel…) et les rivières sous les ponts, relevés dans
 * OpenStreetMap (tools/routes/tremblant-water.mjs) : contour tourné et posé comme le tracé, niveau réel ramené au datum.
 */
export const TREMBLANT_WATER: WaterDef[] = TREMBLANT_LAKES.map((l) => ({
  id: `tremblant-${l.id}`,
  name: l.name || 'Lac',
  level: Math.round((l.level - TREMBLANT_DATUM_M) * 10) / 10,
  shore: l.shore.map(([x, z]) => regionToWorld(PLACE, x, z)),
}))
  // Seulement là où le relief est tout réel : à l'ouest du fondu, les lacs tomberaient dans le pays inventé.
  .filter((w) => Math.min(...w.shore.map((p) => p[0])) >= LAKES_FROM_X)
  .concat(
    // La rivière du Diable et la rivière Rouge, sous les ponts : un bout de rivière autour de chacun.
    TREMBLANT_RIVERS.map((r) => ({
      id: `tremblant-${r.id}`,
      name: r.name,
      kind: 'river' as const,
      level: Math.round((r.level - TREMBLANT_DATUM_M) * 10) / 10,
      shore: r.shore.map(([x, z]) => regionToWorld(PLACE, x, z)),
    })),
  );

export const TREMBLANT_REGION: RealRegion = {
  id: 'tremblant',
  edges: [ID.station, ID.ryan, ID.route117, ID.jovite, ID.duplessis],
  origin: PLACE.origin,
  turns: PLACE.turns,
  datumM: TREMBLANT_DATUM_M,
  // À l'est des Érables, au-delà du vélodrome et du Col : le relief mesuré s'installe vers l'est.
  terrainFadeX: [3700, 4500],
  reliefFadeX: [3700, 4300],
  // Vallée de la Rivière du Diable vers 200 m ; la forêt couvre tout, sommet du mont Tremblant (875 m) compris.
  floorM: 200,
  treeLineM: 1400,
  // Les Laurentides en automne (« Laurentides · Automne ») : érables rouges et orangés, bouleaux jaunes, entre les sapins.
  fall: 0.8,
  // De décembre à février, les Laurentides sont sous la neige.
  winter: true,
};
