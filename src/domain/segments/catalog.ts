import { WORLDS } from '../course/courses/worlds';
import { guideSteps } from '../course/network';

/**
 * Les segments chronométrés (docs/design/segments.md). Un segment est un tronçon d'une ou plusieurs routes, parcouru
 * dans un sens. Son identifiant ne change jamais : les temps gardés s'y rapportent. Si la route change (longueur ou
 * dénivelé, figés par le test), le segment prend un nouvel identifiant.
 */
/** `lap` : le tour complet d'un circuit, chronométré en fond par-dessus ses montées et ses sprints ; sans maillot. */
export type SegmentKind = 'climb' | 'sprint' | 'lap';
export type SegmentArea = 'erables' | 'arc-en-ciel' | 'alpe' | 'tremblant' | 'montreal';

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

/** La ligne d'un tour complet, sur sa première route, en m : sous l'arche d'arrivée du parcours, juste après son départ. */
export const LAP_LINE_M = 22;

/** Les routes du parcours `courseId`, dans l'ordre et le sens où on les prend : d'une ligne à la même ligne, un tour plus loin. */
const lap = (id: string, name: string, area: SegmentArea, courseId: string): Segment => {
  const [first, ...rest] = guideSteps(WORLDS.course(courseId)!).map((step) => ({ ...whole(step.id), forward: step.forward }));
  return { id, name, kind: 'lap', area, legs: [{ ...first!, from: LAP_LINE_M }, ...rest, { ...first!, to: LAP_LINE_M }] };
};

export const SEGMENTS: readonly Segment[] = [
  climb('alpe-dhuez', 'Alpe d’Huez', 'alpe', on('alpe-d211', 1320, 14590)),
  climb('col', 'Col des Érables', 'erables', on('col', 110, 6300)),
  climb('spirale', 'La Spirale', 'arc-en-ciel', on('spirale', 70, 3190)),
  lap('tour-gp-montreal', 'Tour du GP de Montréal', 'montreal', 'montreal'),
  climb('camillien', 'Camillien-Houde', 'montreal', on('montreal-camillien', 10, 1590)),
  climb('collines', 'Les Collines', 'erables', on('collines-est', 140, 1590)),
  climb('mur', 'Le Mur', 'erables', on('mur', 590, 1890)),
  climb('polytechnique', 'Polytechnique', 'montreal', on('montreal-polytechnique', 1990, 2640)),
  climb('pagnuelo', 'Pagnuelo', 'montreal', on('montreal-pagnuelo', 1850, 2340)),
  lap('tour-tremblant', 'Tour de Mont-Tremblant', 'tremblant', 'tremblant'),
  climb('duplessis', 'Chemin Duplessis', 'tremblant', on('tremblant-duplessis', 4890, 5270)),
  sprint('sprint-vallee', 'Sprint de la Vallée', 'erables', on('vallee', 1620, 1920)),
  sprint('sprint-pres', 'Sprint des Prés', 'erables', on('pres', 3120, 3420)),
  sprint('sprint-canal', 'Sprint du Canal', 'erables', on('canal', 100, 400)),
  sprint('sprint-saint-jovite', 'Sprint de Saint-Jovite', 'tremblant', on('tremblant-jovite', 2390, 2690)),
  sprint('tour-velodrome', 'Tour du vélodrome', 'erables', whole('velodrome-piste-2'), whole('velodrome-piste-1')),
  sprint('sprint-pagnuelo', 'Sprint Pagnuelo', 'montreal', on('montreal-pagnuelo', 20, 320)),
  sprint('sprint-crete', 'Sprint de la Crête', 'arc-en-ciel', on('crete', 2200, 2500)),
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
