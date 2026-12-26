import type { JourneyPoint } from '../../domain/course/track';
import { PassingPlanner, type PassingRider } from '../../domain/sim/passing';
import type { RemoteRiderView } from '../../infra/net/world-client';
import { laneOf } from './others-model';

/** Identifiant du joueur local parmi les coureurs : les numéros de la salle sont positifs. */
const SELF = -1;

export interface Lanes {
  /** Écart à l'axe du joueur local, en m (positif à gauche). */
  self: number;
  /** Écart à l'axe de chaque autre coureur, par numéro. */
  others: ReadonlyMap<number, number>;
}

/** La place de chacun en travers de la route, à chaque image : le joueur et les autres, avec leurs dépassements. */
export class Traffic {
  private readonly planner = new PassingPlanner();

  constructor(private readonly laneM: number) {
    this.holdSelf(); // le joueur paraît dans sa voie, même si d'autres attendent au même endroit
  }

  /** Pendant le départ du garage, l'avatar est dessiné dans sa voie : il en repart en douceur une fois sur la route. */
  holdSelf(): void {
    this.planner.settle(SELF, this.laneM);
  }

  update(dtS: number, self: { point: JourneyPoint; speedMs: number; sideM?: number }, riders: readonly RemoteRiderView[]): Lanes {
    // Du peloton moi aussi dès que quelqu'un y est placé avec moi : entre eux, on ne se double pas (domain/sim/passing.ts).
    const packed = riders.some((r) => r.inPack);
    const all: PassingRider[] = [toPassing(SELF, self.point, self.speedMs, this.laneM + (self.sideM ?? 0), packed)];
    for (const r of riders) all.push(toPassing(r.slot, r.point, r.speedMs, r.sideM === undefined ? laneOf(r.slot, this.laneM) : this.laneM + r.sideM, !!r.inPack));
    const offsets = this.planner.update(dtS, all);
    return { self: offsets.get(SELF)!, others: offsets };
  }

  /** Vitesse en travers de la route, en m/s (positive vers la gauche) : le vélo s'oriente et se penche avec. */
  get selfDrift(): number {
    return this.planner.driftOf(SELF);
  }

  driftOf(slot: number): number {
    return this.planner.driftOf(slot);
  }
}

const toPassing = (id: number, p: JourneyPoint, speedMs: number, baseM: number, pack: boolean): PassingRider => ({
  id, x: p.x, y: p.y, z: p.z, heading: p.heading, speedMs, baseM, pack,
});
