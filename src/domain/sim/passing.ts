/**
 * Dépassements : qui double qui, et donc où chaque coureur se place en travers de la route. Celui qui en rattrape un
 * autre reste dans sa roue (pour l'aspiration) puis déboîte au dernier moment, le double et se rabat, sans jamais
 * franchir la ligne centrale. La place voulue vient de `lane-fit`, le mouvement de `lane-motion`. Calcul pur, fait par
 * chaque client sur les coureurs qu'il voit : c'est un placement à l'image, sans effet sur la physique, l'aspiration ni
 * le réseau. Voir docs/design/depassements.md.
 *
 * Les positions sont celles de l'axe de la route ; l'écart latéral se compte depuis cet axe, dans le sens de marche du
 * coureur, positif à gauche (comme `sideOf`).
 */
import { fitLanes } from './lane-fit';
import { LaneMotion } from './lane-motion';

/** Deux coureurs plus proches que cela en long se toucheraient sur la même ligne (longueur d'un vélo), en m. */
const OVERLAP_M = 1.8;
/** On se rabat quand celui qu'on a doublé est au moins à cette distance derrière (ou devant, si on y renonce), en m. */
const CLEAR_M = 3;
/** On déboîte tant de secondes avant de toucher sa roue, pas plus tôt, et jamais de plus loin que cela. */
const PASS_LEAD_S = 1;
/** Sauf pour passer à côté de deux qui sont déjà de front : celui du milieu doit d'abord resserrer. */
const CROWDED_LEAD_S = 1.6;
const LEAD_MAX_M = 15;
/** Vitesse de rapprochement qui déclenche un dépassement, et celle sous laquelle on y renonce, en m/s. */
const CLOSING_START_MS = 0.4;
const CLOSING_STOP_MS = 0.1;
/** Plus loin, deux coureurs s'ignorent, en m. */
const RANGE_M = 120;
/** Même route : écart toléré entre les axes, en travers et en hauteur (plus la pente), et entre les caps. */
const SAME_ROAD_M = 3;
const SAME_LEVEL_M = 4;
const SAME_SLOPE = 0.15;
const SAME_WAY_RAD = (70 * Math.PI) / 180;
/** Écart latéral sous lequel deux coureurs au même niveau sont l'un sur l'autre, en m. */
const SHOULDER_M = 0.8;

export interface PassingRider {
  id: number;
  /** Point de l'axe de la route sous le coureur, en m ; `y` : altitude. */
  x: number;
  y: number;
  z: number;
  /** Cap en rad, `atan2(dz, dx)`. */
  heading: number;
  speedMs: number;
  /** Place du coureur quand il ne double personne, en m. */
  baseM: number;
  /**
   * Placé par le peloton d'une séance de groupe (domain/group/pack.ts), qui règle déjà qui est où et à quel rythme : entre
   * eux pas de dépassement, et chacun est à sa place sans délai.
   */
  pack?: boolean;
}

const wrapPi = (a: number) => {
  let x = (a + Math.PI) % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x - Math.PI;
};

/** Distance de `b` à `a` le long de la route (positive devant), s'ils sont sur la même route dans le même sens. */
export function alongOf(a: PassingRider, b: PassingRider): number | undefined {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  if (Math.abs(dx) > RANGE_M || Math.abs(dz) > RANGE_M) return undefined;
  const turn = wrapPi(b.heading - a.heading);
  if (Math.abs(turn) >= SAME_WAY_RAD) return undefined; // en face, ou route qui croise
  // Le cap moyen est celui de la corde d'un virage régulier : l'écart en travers reste nul sur la même route, même courbe.
  const mean = a.heading + turn / 2;
  const alongM = dx * Math.cos(mean) + dz * Math.sin(mean);
  if (Math.abs(dx * Math.sin(mean) - dz * Math.cos(mean)) > SAME_ROAD_M) return undefined;
  if (Math.abs(b.y - a.y) > SAME_LEVEL_M + SAME_SLOPE * Math.abs(alongM)) return undefined;
  return alongM;
}

/** La distance devant soi à partir de laquelle on déboîte, en m. */
const leadM = (closingMs: number, leadS: number) => Math.min(LEAD_MAX_M, OVERLAP_M + Math.max(0, closingMs) * leadS);

export class PassingPlanner {
  /** Pour chaque coureur, ceux qu'il est en train de doubler (ou à côté de qui il s'est déporté). */
  private readonly passing = new Map<number, Set<number>>();
  private readonly motions = new Map<number, LaneMotion>();
  private readonly offsets = new Map<number, number>();

  /** Avance de `dtS` secondes ; renvoie l'écart à l'axe de chaque coureur reçu, en m. */
  update(dtS: number, riders: readonly PassingRider[]): ReadonlyMap<number, number> {
    const byId = new Map(riders.map((r) => [r.id, r]));
    const base = new Map(riders.map((r) => [r.id, r.baseM]));
    this.forget(byId);
    this.release(byId);
    this.start(riders);
    this.shoulder(riders, base);
    const targets = fitLanes(base, this.passing);

    this.offsets.clear();
    for (const r of riders) {
      const target = targets.get(r.id)!;
      let motion = this.motions.get(r.id);
      if (!motion) this.motions.set(r.id, (motion = new LaneMotion(target))); // un nouveau venu paraît à sa place
      else if (r.pack && !this.involved(r.id)) motion.follow(dtS, target);
      else motion.step(dtS, target, r.baseM);
      this.offsets.set(r.id, motion.offsetM);
    }
    return this.offsets;
  }

  /** Tient le coureur `id` à la place `offsetM`, immobile : il en repartira en douceur. */
  settle(id: number, offsetM: number): void {
    this.motions.set(id, new LaneMotion(offsetM));
  }

  /** Vitesse en travers du coureur `id`, en m/s (positive vers la gauche) : le rendu l'oriente et le penche avec. */
  driftOf(id: number): number {
    return this.motions.get(id)?.velocityMs ?? 0;
  }

  private forget(byId: ReadonlyMap<number, PassingRider>) {
    for (const id of this.motions.keys()) if (!byId.has(id)) this.motions.delete(id);
    for (const [id, set] of this.passing) {
      if (!byId.has(id)) this.passing.delete(id);
      else for (const other of set) if (!byId.has(other)) set.delete(other);
    }
  }

  /** Fin d'un dépassement : doublé et distancé, parti ailleurs, ou rattrapage abandonné sans être à sa hauteur. */
  private release(byId: ReadonlyMap<number, PassingRider>) {
    for (const [id, set] of this.passing) {
      const a = byId.get(id)!;
      for (const otherId of set) {
        const b = byId.get(otherId)!;
        const along = alongOf(a, b);
        const closing = a.speedMs - b.speedMs;
        const over =
          (a.pack && b.pack) ||
          along === undefined ||
          along < -CLEAR_M ||
          along > leadM(closing, CROWDED_LEAD_S) + CLEAR_M || // retombé loin derrière : il reprend la roue
          (along > CLEAR_M && closing < CLOSING_STOP_MS); // plus loin qu'à la mise à hauteur : pas d'ondulation dans la roue
        if (over) set.delete(otherId);
      }
      if (!set.size) this.passing.delete(id);
    }
  }

  private start(riders: readonly PassingRider[]) {
    for (const a of riders) {
      for (const b of riders) {
        const closing = a.speedMs - b.speedMs;
        if (a === b || (a.pack && b.pack) || closing <= CLOSING_START_MS || this.linked(a.id, b.id)) continue;
        const along = alongOf(a, b);
        const leadS = this.passing.has(b.id) ? CROWDED_LEAD_S : PASS_LEAD_S;
        if (along !== undefined && along > -OVERLAP_M && along <= leadM(closing, leadS)) this.link(a.id, b.id);
      }
    }
  }

  /** Deux coureurs à hauteur qui se retrouveraient au même endroit : celui de derrière déboîte (à égalité, le plus grand numéro). */
  private shoulder(riders: readonly PassingRider[], base: ReadonlyMap<number, number>) {
    const targets = fitLanes(base, this.passing);
    for (const a of riders) {
      for (const b of riders) {
        if (a === b || (a.pack && b.pack) || Math.abs(targets.get(a.id)! - targets.get(b.id)!) >= SHOULDER_M || this.linked(a.id, b.id)) continue;
        const along = alongOf(a, b);
        if (along === undefined || Math.abs(along) >= OVERLAP_M) continue;
        if ((along > 0 || (along === 0 && a.id > b.id)) && !this.passes(b.id, a.id)) this.link(a.id, b.id);
      }
    }
  }

  /** Double quelqu'un, ou se fait doubler. */
  private involved(id: number) {
    return this.passing.has(id) || [...this.passing.values()].some((set) => set.has(id));
  }

  private linked(a: number, b: number) {
    return !!(this.passing.get(a)?.has(b) || this.passing.get(b)?.has(a));
  }

  /** `a` double-t-il `b`, directement ou par d'autres ? Le lien inverse ferait une boucle. */
  private passes(a: number, b: number, seen = new Set<number>()): boolean {
    seen.add(a);
    for (const next of this.passing.get(a) ?? []) {
      if (next === b || (!seen.has(next) && this.passes(next, b, seen))) return true;
    }
    return false;
  }

  private link(passer: number, passed: number) {
    let set = this.passing.get(passer);
    if (!set) this.passing.set(passer, (set = new Set()));
    set.add(passed);
  }
}
