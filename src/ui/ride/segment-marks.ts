/** Le départ et l'arrivée du segment sur la carte de l'encart et sur le profil du bas (sans DOM). */
import type { PlacedSegment } from '../../domain/segments/placement';
import type { Journey } from '../../domain/sim/journey';
import type { MapOverlay } from './ride-map';

const START = '#FFFFFF';
const FINISH = '#14171A';

export function segmentMapOverlay(journey: Journey, placed: PlacedSegment): MapOverlay {
  const start = journey.pointAt(placed.startM);
  const finish = journey.pointAt(placed.endM);
  return (project) =>
    mark(project(start), 'depart', START, FINISH) + mark(project(finish), 'arrivee', FINISH, START);
}

/** Un losange : plein blanc au départ, plein noir à l'arrivée, chacun cerclé de l'autre couleur. */
function mark([x, y]: [number, number], name: string, fill: string, edge: string): string {
  const r = 5;
  return `<path data-mark="${name}" d="M${x.toFixed(1)} ${(y - r).toFixed(1)}l${r} ${r}l${-r} ${r}l${-r} ${-r}Z" fill="${fill}" stroke="${edge}" stroke-width="1.6"/>`;
}

export interface ProfileMark {
  name: 'depart' | 'arrivee';
  /** Où le tracer sur la largeur du profil, de 0 à 1. */
  at: number;
}

/** Le départ et l'arrivée qui tombent sur la route que montre le profil. */
export function profileMarks(road: { startM: number; lengthM: number }, placed: PlacedSegment | undefined): ProfileMark[] {
  if (!placed) return [];
  const marks: ProfileMark[] = [
    { name: 'depart', at: (placed.startM - road.startM) / road.lengthM },
    { name: 'arrivee', at: (placed.endM - road.startM) / road.lengthM },
  ];
  return marks.filter((m) => m.at >= 0 && m.at <= 1);
}
