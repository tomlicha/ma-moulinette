import { tr } from '../../../shared/i18n/tr';
import { FLAT_END_M, regionToWorld, type CourseDef, type EdgeDef, type Landmark, type NodeDef, type RealRegion } from '../network';
import { smoothAltitudes } from './alpe-dhuez';
import { undelta } from './alpe-dhuez-data';
import { REAL_LANDMARKS } from './landmarks-data';
import { MONTREAL_ROADS } from './montreal-data';
import { placeLandmarks } from './real-landmarks';
import type { MeasuredRoad } from './tremblant-data';

/**
 * Le circuit du Grand Prix Cycliste de Montréal, le vrai, dans le monde des Érables, au sud de La Rive : de la ligne
 * d'arrivée, avenue du Parc, la côte Camillien-Houde, le chemin Remembrance, la côte de la Polytechnique, l'avenue
 * Pagnuelo, le boulevard du Mont-Royal, puis l'avenue du Parc en descente jusqu'au demi-tour et en montée jusqu'à la
 * ligne : 12,6 km par tour. Tracé et altitudes réels (tools/routes/montreal.mjs) à l'échelle 1 ; pour le raccorder
 * (docs/design/vraies-routes.md), il est **tourné d'un quart de tour** (l'avenue du Parc file vers le nord, vers La Rive)
 * et **abaissé** pour que le demi-tour, le point le plus bas, soit à l'altitude de La Rive. Les panneaux, la carte et le
 * profil affichent ses vraies cotes (`datumM`).
 */

/**
 * Place des données (origine : la ligne d'arrivée) dans le monde des Érables, tournées d'un quart de tour sans miroir :
 * leur ouest (le mont Royal) devient le sud, et le demi-tour de l'avenue du Parc arrive à 1,1 km au sud-ouest de La Rive.
 */
const PLACE: Pick<RealRegion, 'origin' | 'turns'> = { origin: [458, 4397], turns: 1 };
/** Altitude de La Rive, où arrive la liaison : le demi-tour y est posé. */
const RIVE_ALT_M = 8;

/**
 * Lissage des altitudes mesurées (une tous les 20 m) : ±1 point (±20 m), deux passes. Le relief LiDAR de la ville a la
 * finesse d'un trottoir ; plus large, il émousserait les 200 m à 11 % de la Polytechnique.
 */
const SMOOTH_HALF = 1;
const SMOOTH_PASSES = 2;
/**
 * Pente maximale admise sur le circuit, en % : les 200 m de la Polytechnique et le pied de la côte Camillien-Houde
 * passent les 10 % du reste du monde. Le home-trainer, lui, reste plafonné à ±10 % (`TRAINER_MAX_GRADE_PCT`).
 */
const MAX_GRADE_PCT = 14;

interface Road {
  plan: [number, number][];
  /** Altitudes réelles lissées, à intervalles égaux du premier point au dernier. */
  alts: number[];
  /** Altitudes réelles mesurées aux deux bouts, sans lissage (il les tire vers l'intérieur de la route). */
  ends: [number, number];
  lengthM: number;
}

function measured(r: MeasuredRoad): Road {
  const zs = undelta(r.z);
  const plan = undelta(r.x).map((x, i) => regionToWorld(PLACE, x, zs[i]!));
  let lengthM = 0;
  for (let i = 1; i < plan.length; i++) lengthM += Math.hypot(plan[i]![0] - plan[i - 1]![0], plan[i]![1] - plan[i - 1]![1]);
  const raw = undelta(r.alts);
  return { plan, alts: smoothAltitudes(raw, SMOOTH_HALF, SMOOTH_PASSES), ends: [raw[0]!, raw[raw.length - 1]!], lengthM };
}

const R = {
  parc: measured(MONTREAL_ROADS.parc),
  camillien: measured(MONTREAL_ROADS.camillien),
  polytechnique: measured(MONTREAL_ROADS.polytechnique),
  pagnuelo: measured(MONTREAL_ROADS.pagnuelo),
  parcBas: measured(MONTREAL_ROADS.parcBas),
};
const first = (r: Road) => r.ends[0];
const last = (r: Road) => r.ends[1];
const mean = (...v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** Altitude réelle du demi-tour de l'avenue du Parc, posée à celle de La Rive. */
export const MONTREAL_DATUM_M = last(R.parcBas) - RIVE_ALT_M;

const ID = {
  parc: 'montreal-parc',
  camillien: 'montreal-camillien',
  polytechnique: 'montreal-polytechnique',
  pagnuelo: 'montreal-pagnuelo',
  parcBas: 'montreal-parc-bas',
  liaison: 'montreal-liaison',
};

const at = (p: [number, number]) => ({ x: p[0], z: p[1] });
const node = (id: string, name: string, p: [number, number], realAlt: number, turnaround?: string): NodeDef => ({
  id,
  name,
  ...at(p),
  altitude: realAlt - MONTREAL_DATUM_M,
  datumM: MONTREAL_DATUM_M,
  ...(turnaround ? { turnaround } : {}),
});

const start = (r: Road) => r.plan[0]!;
const end = (r: Road) => r.plan[r.plan.length - 1]!;

export const MONTREAL_NODES: NodeDef[] = [
  node('montreal-arrivee', tr('Ligne d’arrivée'), start(R.parc), mean(first(R.parc), first(R.parcBas))),
  node('montreal-camillien', 'Côte Camillien-Houde', start(R.camillien), mean(last(R.parc), first(R.camillien), last(R.pagnuelo))),
  node('montreal-cote-des-neiges', 'Côte-des-Neiges', start(R.polytechnique), mean(last(R.camillien), first(R.polytechnique))),
  node('montreal-montpetit', 'Université de Montréal', start(R.pagnuelo), mean(last(R.polytechnique), first(R.pagnuelo))),
  node('montreal-demi-tour', tr('Avenue du Parc, demi-tour'), end(R.parcBas), last(R.parcBas), ID.parcBas),
];
const nodeAlt = (id: string) => MONTREAL_NODES.find((n) => n.id === id)!.altitude + MONTREAL_DATUM_M;

/**
 * Raccord au nœud, en m : le réseau pose la route à plat sur ses `FLAT_END_M` derniers mètres, à l'altitude du nœud.
 * Dans une rampe (le pied de la côte Camillien-Houde est à 8 %), le profil mesuré y arrive plus haut ou plus bas : l'écart
 * se reprend en pente douce sur ces mètres-là, au lieu d'une marche.
 */
const JOIN_M = 120;

/** Une route mesurée : tracé et profil réels, raccordés aux altitudes de ses nœuds. */
function road(id: string, name: string, from: string, to: string, r: Road, maxGradePct?: number): EdgeDef {
  const n = r.alts.length - 1;
  const L = r.lengthM;
  const altAt = (s: number) => {
    const f = (Math.min(Math.max(s, 0), L) / L) * n;
    const i = Math.min(n - 1, Math.floor(f));
    return r.alts[i]! + (r.alts[i + 1]! - r.alts[i]!) * (f - i);
  };
  const flat = FLAT_END_M + 5;
  const gapFrom = nodeAlt(from) - altAt(flat);
  const gapTo = nodeAlt(to) - altAt(L - flat);
  const ramp = (t: number) => Math.max(0, 1 - t / JOIN_M);
  return {
    id,
    name,
    from,
    to,
    plan: r.plan.slice(1, -1),
    profile: r.alts
      .map((alt, i): [number, number] => {
        const s = (i / n) * L;
        const joined = alt + gapFrom * ramp(s - flat) + gapTo * ramp(L - flat - s);
        return [i / n, Math.round((joined - MONTREAL_DATUM_M) * 100) / 100];
      })
      .filter(([f]) => f * L >= flat && f * L <= L - flat),
    datumM: MONTREAL_DATUM_M,
    ...(maxGradePct ? { maxGradePct } : {}),
  };
}

/** Un point `m` mètres au-delà du demi-tour, dans l'axe de l'avenue du Parc. */
function ahead(m: number): [number, number] {
  const u = end(R.parcBas);
  const v = R.parcBas.plan[R.parcBas.plan.length - 2]!;
  const len = Math.hypot(u[0] - v[0], u[1] - v[1]);
  return [Math.round(u[0] + ((u[0] - v[0]) * m) / len), Math.round(u[1] + ((u[1] - v[1]) * m) / len)];
}

export const MONTREAL_EDGES: EdgeDef[] = [
  road(ID.parc, 'Avenue du Parc', 'montreal-arrivee', 'montreal-camillien', R.parc, MAX_GRADE_PCT),
  road(ID.camillien, 'Côte Camillien-Houde', 'montreal-camillien', 'montreal-cote-des-neiges', R.camillien, MAX_GRADE_PCT),
  road(ID.polytechnique, 'Côte de la Polytechnique', 'montreal-cote-des-neiges', 'montreal-montpetit', R.polytechnique, MAX_GRADE_PCT),
  road(ID.pagnuelo, 'Avenue Pagnuelo', 'montreal-montpetit', 'montreal-camillien', R.pagnuelo, MAX_GRADE_PCT),
  road(ID.parcBas, 'Avenue du Parc', 'montreal-arrivee', 'montreal-demi-tour', R.parcBas),
  {
    // La liaison, inventée et plate : de La Rive au demi-tour, dans le prolongement de l'avenue du Parc (tout droit au
    // demi-tour), puis vers La Rive.
    id: ID.liaison,
    name: 'Route de Montréal',
    from: 'rive',
    to: 'montreal-demi-tour',
    plan: [ahead(650), ahead(300)],
    profile: [],
  },
];

export const MONTREAL_COURSE: CourseDef = {
  id: 'montreal',
  name: 'GP de Montréal',
  emoji: '🏙️',
  description:
    tr('Le circuit du Grand Prix Cycliste de Montréal autour du mont Royal : la côte Camillien-Houde, la Polytechnique, l’avenue Pagnuelo et l’arrivée en montée sur l’avenue du Parc. 12,6 km par tour.'),
  tagline: tr('Mont Royal · Fin d’été'),
  winterTagline: tr('Mont Royal · Hiver'),
  credit: tr('Tracé © les contributeurs d’OpenStreetMap (ODbL) · relief Ressources naturelles Canada (Licence du gouvernement ouvert – Canada).'),
  guide: [ID.parc, ID.camillien, ID.polytechnique, ID.pagnuelo, `-${ID.parc}`, ID.parcBas, `-${ID.parcBas}`],
};

/** Sites (le belvédère, la croix, l'oratoire, l'université) et allure des rues, relevés dans OpenStreetMap. */
export const MONTREAL_LANDMARKS: Landmark[] = [
  ...placeLandmarks(REAL_LANDMARKS.montreal, PLACE, {
    parc: { edge: ID.parc, ...R.parc },
    camillien: { edge: ID.camillien, ...R.camillien },
    polytechnique: { edge: ID.polytechnique, ...R.polytechnique },
    pagnuelo: { edge: ID.pagnuelo, ...R.pagnuelo },
    parcBas: { edge: ID.parcBas, ...R.parcBas },
  }),
  // La liaison, inventée, prolonge l'avenue du Parc : elle est en ville elle aussi, sur toute sa longueur (1 739 m ; le réseau refuse un `to` plus grand, le test de la ville vérifie que son bout est couvert).
  { kind: 'stretch', edge: ID.liaison, from: 0, to: 1730, character: 'town' },
];

export const MONTREAL_REGION: RealRegion = {
  id: 'montreal',
  edges: [ID.parc, ID.camillien, ID.polytechnique, ID.pagnuelo, ID.parcBas],
  origin: PLACE.origin,
  turns: PLACE.turns,
  datumM: MONTREAL_DATUM_M,
  // Au sud de La Rive, entre l'Alpe (à l'ouest) et Mont-Tremblant (à l'est), qui ne la touchent pas : le relief mesuré
  // s'installe vers le sud, dans une bande d'est en ouest.
  terrainFadeX: [-900, -200, 3100, 3600],
  terrainFadeZ: [3300, 3900],
  reliefFadeX: [-900, -200, 3100, 3600],
  reliefFadeZ: [3300, 3800],
  // L'île de Montréal vers 20 m ; le mont Royal (233 m) est boisé jusqu'au sommet.
  floorM: 20,
  treeLineM: 1400,
  // Tout le circuit est en ville, sauf le parc du mont Royal (le tronçon `'park'` de la côte Camillien-Houde) ; la liaison
  // inventée n'a pas de relief mesuré mais elle est en ville.
  city: { edges: [ID.parc, ID.camillien, ID.polytechnique, ID.pagnuelo, ID.parcBas, ID.liaison], fadeM: 200 },
  // De décembre à février, Montréal est sous la neige.
  winter: true,
  // Vers l'ouest, la neige déborde du relief mesuré : les collines vues de l'avenue du Parc sont blanches aussi.
  winterFadeX: [-1500, -800, 3100, 3600],
};
