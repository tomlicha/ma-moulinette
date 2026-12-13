/**
 * Le peloton d'une séance de groupe (docs/design/groupe.md) : tous rejouent la même simulation, ses membres sont donc au
 * même point que moi. On les place à partir de **ma** position, chacun à sa place selon son rang d'arrivée, sans lire la
 * leur sur le réseau : ni retard, ni gigue, ni à-coups.
 */
import type { JourneyPoint } from '../../domain/course/track';
import { DRIFT_DISTANCE_M } from '../../domain/group/drift';
import type { RemoteRiderView } from '../../infra/net/world-client';

/** Une rangée : écart en travers depuis ma voie (positif à gauche) et avance, en m. Personne derrière : la vue reste dégagée. */
const ROW = [[1, 0.6], [-1, 0.6], [0, 2.6]] as const;
const ROW_M = 4;

/**
 * `riders` avec les membres du groupe (`groupRank` de 0 ou plus) replacés autour de moi, qui suis à `dist` sur mon trajet. Un membre
 * que le réseau montre loin (arrivé en retard, route ratée) reste où il est.
 */
export function inFormation(riders: readonly RemoteRiderView[], dist: number, speedMs: number, pointAt: (d: number) => JourneyPoint): readonly RemoteRiderView[] {
  const me = pointAt(dist);
  return riders.map((r) => {
    if (r.groupRank === undefined || r.groupRank < 0 || Math.hypot(r.point.x - me.x, r.point.z - me.z) > DRIFT_DISTANCE_M) return r;
    const [sideM, aheadM] = ROW[r.groupRank % ROW.length]!;
    const d = dist + aheadM + Math.floor(r.groupRank / ROW.length) * ROW_M;
    return { ...r, point: pointAt(d), speedMs, sideM };
  });
}
