import { tr } from '../../shared/i18n/tr';
import { WORLDS } from '../course/courses/worlds';
import { guideSteps } from '../course/network';

/**
 * Les segments chronométrés (docs/design/segments.md). Un segment est un tronçon d'une ou plusieurs routes, parcouru
 * dans un sens. Son identifiant ne change jamais : les temps gardés s'y rapportent. Si la route change (longueur ou
 * dénivelé, figés par le test), le segment prend un nouvel identifiant.
 */
/**
 * `lap` : le tour complet d'un circuit ; `bend` : un virage de l'Alpe d'Huez au suivant ; `sector` : une longue portion
 * roulante ; `descent` : une descente ; `round-trip` : une route à l'aller puis au retour. Tous se chronomètrent en fond,
 * par-dessus les montées et les sprints, et ne donnent pas de maillot.
 */
export type SegmentKind = 'climb' | 'sprint' | 'lap' | 'bend' | 'sector' | 'descent' | 'round-trip';
/** Une montée ou un sprint : annoncé, suivi à l'écran, avec son arche et son maillot. */
export type SectionKind = 'climb' | 'sprint';
export const isSection = (kind: SegmentKind): kind is SectionKind => kind === 'climb' || kind === 'sprint';
export type SegmentArea = 'erables' | 'arc-en-ciel' | 'alpe' | 'virages-alpe' | 'tremblant' | 'montreal';

/** Un tronçon de route, en abscisses `s` depuis son nœud de départ. */
export interface SegmentLeg {
  edgeId: string;
  forward: boolean;
  from: number;
  to: number;
}

export interface Segment {
  id: string;
  name: string;
  kind: SegmentKind;
  area: SegmentArea;
  legs: readonly SegmentLeg[];
}

const on = (edgeId: string, from: number, to: number): SegmentLeg => ({ edgeId, forward: true, from, to });
const whole = (edgeId: string): SegmentLeg => on(edgeId, 0, WORLDS.edges.get(edgeId)!.lengthM);
const climb = (id: string, name: string, area: SegmentArea, ...legs: SegmentLeg[]): Segment => ({ id, name, kind: 'climb', area, legs });
const sprint = (id: string, name: string, area: SegmentArea, ...legs: SegmentLeg[]): Segment => ({ id, name, kind: 'sprint', area, legs });
/** La même portion, prise dans l'autre sens : de `to` à `from`. */
const back = (edgeId: string, from: number, to: number): SegmentLeg => ({ edgeId, forward: false, from, to });
const sector = (id: string, name: string, area: SegmentArea, leg: SegmentLeg): Segment => ({ id, name, kind: 'sector', area, legs: [leg] });
const descent = (id: string, name: string, area: SegmentArea, leg: SegmentLeg): Segment => ({ id, name, kind: 'descent', area, legs: [leg] });

/** Une route de la ligne `lineM` jusqu'à son bout, puis retour à la même ligne. */
const roundTrip = (id: string, name: string, area: SegmentArea, edgeId: string, lineM: number): Segment => {
  const end = WORLDS.edges.get(edgeId)!.lengthM;
  return { id, name, kind: 'round-trip', area, legs: [on(edgeId, lineM, end), back(edgeId, lineM, end)] };
};

/** La ligne d'un tour complet, sur sa première route, en m : sous l'arche d'arrivée du parcours, juste après son départ. */
export const LAP_LINE_M = 22;

/** Les routes du parcours `courseId`, dans l'ordre et le sens où on les prend : d'une ligne à la même ligne, un tour plus loin. */
const lap = (id: string, name: string, area: SegmentArea, courseId: string): Segment => {
  const [first, ...rest] = guideSteps(WORLDS.course(courseId)!).map((step) => ({ ...whole(step.id), forward: step.forward }));
  return { id, name, kind: 'lap', area, legs: [{ ...first!, from: LAP_LINE_M }, ...rest, { ...first!, to: LAP_LINE_M }] };
};

/** La ligne d'arrivée de la montée de l'Alpe d'Huez sur la D 211, en m : celle des courses, à la station. */
const ALPE_FINISH_M = 15_140;
/** Le sommet de ses 21 virages, du 21 au 1, en m : ceux des panneaux (`findHairpins`, un test le vérifie). */
const ALPE_BENDS = [2150, 2833, 3018, 3290, 3638, 4513, 4868, 5623, 6085, 6573, 7165, 7703, 8305, 8813, 9273, 9948, 10473, 10918, 11763, 12193, 12730];

/** D'un virage au suivant ; le dernier secteur va du virage 1 à l'arrivée. */
const bends: Segment[] = ALPE_BENDS.map((from, i) => {
  const number = ALPE_BENDS.length - i;
  const name = tr('Virage {number} → {next}', { number, next: number > 1 ? number - 1 : tr('arrivée') });
  return { id: `alpe-virage-${number}`, name, kind: 'bend', area: 'virages-alpe', legs: [on('alpe-d211', from, ALPE_BENDS[i + 1] ?? ALPE_FINISH_M)] };
});

export const SEGMENTS: readonly Segment[] = [
  // De la ligne de départ des courses à leur arrivée (13,8 km). Nouvel identifiant : la route a été corrigée en haut.
  climb('alpe-dhuez-21', 'Alpe d’Huez', 'alpe', on('alpe-d211', 1330, ALPE_FINISH_M)),
  ...bends,
  climb('col', tr('Col des Érables'), 'erables', on('col', 110, 6300)),
  climb('spirale', tr('La Spirale'), 'arc-en-ciel', on('spirale', 70, 3190)),
  lap('tour-gp-montreal', tr('Tour du GP de Montréal'), 'montreal', 'montreal'),
  climb('camillien', 'Camillien-Houde', 'montreal', on('montreal-camillien', 10, 1590)),
  climb('collines', tr('Les Collines'), 'erables', on('collines-est', 140, 1590)),
  climb('mur', tr('Le Mur'), 'erables', on('mur', 590, 1890)),
  climb('polytechnique', 'Polytechnique', 'montreal', on('montreal-polytechnique', 1990, 2640)),
  climb('pagnuelo', 'Pagnuelo', 'montreal', on('montreal-pagnuelo', 1850, 2340)),
  lap('tour-tremblant', tr('Tour de Mont-Tremblant'), 'tremblant', 'tremblant'),
  // Dans l'ordre du parcours. La 117 à l'aller et la côte du Duplessis sont les segments Strava (4291158 et 7405578).
  sector('secteur-ryan-117', tr('Montée Ryan vers la 117'), 'tremblant', on('tremblant-ryan', 100, 9340)),
  descent('descente-ryan', tr('Descente Ryan'), 'tremblant', on('tremblant-ryan', 4780, 5480)),
  sector('secteur-117-labelle', tr('117 vers Labelle'), 'tremblant', on('tremblant-117', 880, 22_490)),
  descent('descente-117', tr('Descente de la 117'), 'tremblant', on('tremblant-117', 5150, 7190)),
  climb('cote-117', tr('Côte de la 117'), 'tremblant', back('tremblant-117', 5150, 7190)),
  sector('secteur-117-tremblant', tr('117 vers Tremblant'), 'tremblant', back('tremblant-117', 880, 22_490)),
  sprint('sprint-saint-jovite', tr('Sprint de Saint-Jovite'), 'tremblant', on('tremblant-jovite', 2390, 2690)),
  climb('cote-ryan', tr('Côte Ryan'), 'tremblant', back('tremblant-ryan', 4780, 5480)),
  sector('secteur-ryan-village', tr('Montée Ryan vers le village'), 'tremblant', back('tremblant-ryan', 100, 9340)),
  climb('duplessis-montee', 'Chemin Duplessis', 'tremblant', on('tremblant-duplessis', 1870, 5350)),
  // Tout l'aller, du début du chemin au demi-tour de Lac-Supérieur (à 50 m près) : en fond, la côte ci-dessus à l'écran.
  sector('duplessis-demi-tour', tr('Chemin Duplessis jusqu’au demi-tour'), 'tremblant', on('tremblant-duplessis', 30, 8780)),
  roundTrip('duplessis-aller-retour', tr('Chemin Duplessis aller-retour'), 'tremblant', 'tremblant-duplessis', 30),
  // Au retour, le mur le plus raide du chemin (Strava 10067711).
  climb('duplessis-raidillon', tr('Raidillon Duplessis'), 'tremblant', back('tremblant-duplessis', 5520, 5700)),
  descent('descente-duplessis', tr('Descente Duplessis'), 'tremblant', back('tremblant-duplessis', 2630, 5350)),
  sprint('sprint-vallee', tr('Sprint de la Vallée'), 'erables', on('vallee', 1620, 1920)),
  sprint('sprint-pres', tr('Sprint des Prés'), 'erables', on('pres', 3120, 3420)),
  sprint('sprint-canal', tr('Sprint du Canal'), 'erables', on('canal', 100, 400)),
  sprint('tour-velodrome', tr('Tour du vélodrome'), 'erables', whole('velodrome-piste-2'), whole('velodrome-piste-1')),
  sprint('sprint-pagnuelo', tr('Sprint Pagnuelo'), 'montreal', on('montreal-pagnuelo', 20, 320)),
  sprint('sprint-crete', tr('Sprint de la Crête'), 'arc-en-ciel', on('crete', 2200, 2500)),
];

const BY_ID = new Map(SEGMENTS.map((s) => [s.id, s]));
export const segmentById = (id: string): Segment | undefined => BY_ID.get(id);

export const segmentLengthM = (s: Segment): number => s.legs.reduce((total, l) => total + l.to - l.from, 0);

/** Altitude d'arrivée moins altitude de départ, en m. */
export function segmentGainM(s: Segment): number {
  const altitude = (leg: SegmentLeg, at: number) => WORLDS.edges.get(leg.edgeId)!.altitudeAt(at);
  const first = s.legs[0]!;
  const last = s.legs[s.legs.length - 1]!;
  return altitude(last, last.forward ? last.to : last.from) - altitude(first, first.forward ? first.from : first.to);
}

export const segmentGradePct = (s: Segment): number => (segmentGainM(s) / segmentLengthM(s)) * 100;
