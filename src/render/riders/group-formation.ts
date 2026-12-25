/**
 * Le peloton d'une séance de groupe (docs/design/groupe.md) : tous rejouent la même simulation, ses membres sont donc au
 * même point que moi. On les place à partir de **ma** position, chacun à sa place selon son rang d'arrivée, sans lire la
 * leur sur le réseau : ni retard, ni gigue, ni à-coups.
 */
import type { JourneyPoint } from '../../domain/course/track';
import { DEFAULT_LOOK } from '../../domain/progress/wardrobe/look';
import { DRIFT_DISTANCE_M } from '../../domain/group/drift';
import type { RemoteRiderView } from '../../infra/net/world-client';

/** Une rangée : écart en travers depuis ma voie (positif à gauche) et avance, en m. Personne derrière : la vue reste dégagée. */
const ROW = [[1, 0.6], [-1, 0.6], [0, 2.6]] as const;
const ROW_M = 4;
/** Numéros des coureurs virtuels : loin de ceux que la salle donne en pratique. */
const VIRTUAL_SLOT = 60_000;

let virtual = 0;

/**
 * Comptes de développement : `count` coureurs virtuels roulent avec moi, pour voir un peloton sans personne en face. Ils
 * n'existent que dans ma vue (ni salle, ni aspiration, ni recalage).
 */
export function setVirtualRiders(count: number): void {
  virtual = count;
}

/** Les coureurs virtuels, à la suite des `members` membres déjà placés. */
function virtualRiders(members: number, speedMs: number, at: JourneyPoint): RemoteRiderView[] {
  return Array.from({ length: virtual }, (_, i) => ({
    slot: VIRTUAL_SLOT + i,
    name: `Virtuel ${i + 1}`,
    groupRank: members + i,
    d: 0,
    point: at,
    gradePct: 0,
    speedMs,
    cadenceRpm: speedMs > 0.3 ? 76 + ((i * 7) % 18) : 0, // les jambes ne tournent pas à l'unisson
    powerW: 0,
    riding: speedMs > 0.3,
    figure: i % 3 === 1 ? 'f' : 'm', // un tiers de femmes : le peloton les montre aussi
    sport: 'bike',
    outfit: DEFAULT_LOOK.outfit,
    activity: 'group',
  }));
}

/**
 * `riders` avec les membres du groupe (`groupRank` de 0 ou plus) replacés autour de moi, qui suis à `dist` sur mon trajet. Un membre
 * que le réseau montre loin (arrivé en retard, route ratée) reste où il est.
 */
export function inFormation(riders: readonly RemoteRiderView[], dist: number, speedMs: number, pointAt: (d: number) => JourneyPoint): readonly RemoteRiderView[] {
  const me = pointAt(dist);
  const members = Math.max(0, ...riders.map((r) => (r.groupRank ?? -1) + 1));
  return [...riders, ...virtualRiders(members, speedMs, me)].map((r) => {
    if (r.groupRank === undefined || r.groupRank < 0 || Math.hypot(r.point.x - me.x, r.point.z - me.z) > DRIFT_DISTANCE_M) return r;
    const [sideM, aheadM] = ROW[r.groupRank % ROW.length]!;
    const d = dist + aheadM + Math.floor(r.groupRank / ROW.length) * ROW_M;
    return { ...r, point: pointAt(d), speedMs, sideM };
  });
}
