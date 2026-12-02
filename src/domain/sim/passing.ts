/**
 * Dépassements : où chaque coureur se place en travers de la route. Celui qui en rattrape un autre se déporte à gauche,
 * le double puis se rabat, sans aller sur quelqu'un qui arrive en face. Calcul pur, fait par chaque client sur les
 * coureurs qu'il voit : c'est un placement à l'image, sans effet sur la physique, l'aspiration ni le réseau.
 * Voir docs/design/depassements.md.
 *
 * Les positions sont celles de l'axe de la route ; l'écart latéral se compte depuis cet axe, dans le sens de marche du
 * coureur, positif à gauche (comme `sideOf`).
 */

/** Écart entre deux coureurs côte à côte, de centre à centre, en m. */
export const PASS_STEP_M = 1.1;
/** Position la plus à gauche quand personne n'arrive en face : on mord sur la voie d'en face, sans la remonter. */
export const LEFT_FREE_M = 1.2;
/** Position la plus à gauche quand quelqu'un arrive : chacun reste chez soi, 0,9 m au moins entre les deux sens. */
export const LEFT_ONCOMING_M = -0.45;
/** Position la plus à droite quand il faut serrer, en m (la chaussée va jusqu'à −3,5 m). */
export const RIGHT_EDGE_M = -2.9;

/** Deux coureurs plus proches que cela en long se toucheraient sur la même ligne (longueur d'un vélo), en m. */
const OVERLAP_M = 1.8;
/** On se rabat quand celui qu'on a doublé est au moins à cette distance derrière, en m. */
const CLEAR_M = 3;
/** On se déporte d'autant plus tôt qu'on arrive vite : tant de secondes avant de le rejoindre, entre ces deux distances. */
const ANTICIPATE_S = 2.5;
const ANTICIPATE_MIN_M = 4;
const ANTICIPATE_MAX_M = 15;
/** Vitesse de rapprochement qui déclenche un dépassement, et celle sous laquelle on y renonce, en m/s. */
const CLOSING_START_MS = 0.4;
const CLOSING_STOP_MS = 0.1;
/** Un coureur en face compte dès cette distance (ou tant de secondes avant le croisement), jusqu'à l'avoir passé. */
const ONCOMING_MIN_M = 40;
const ONCOMING_S = 4;
const ONCOMING_PASSED_M = 4;
/** Plus loin, deux coureurs s'ignorent, en m. */
const RANGE_M = 120;
/** Même route : écart toléré entre les axes, en travers et en hauteur (plus la pente), et entre les caps. */
const SAME_ROAD_M = 3;
const SAME_LEVEL_M = 4;
const SAME_SLOPE = 0.15;
const SAME_WAY_RAD = (70 * Math.PI) / 180;
const FACING_RAD = (110 * Math.PI) / 180;
/** Raideur du déport, en 1/s, et vitesse latérale maximale, en m/s (plus vive pour s'écarter de quelqu'un en face). */
const MOVE_RATE = 3;
const MOVE_MAX_MS = 1.8;
const MOVE_URGENT_MS = 3;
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
}

interface Pair {
  way: 'same' | 'facing';
  /** Distance de l'autre le long de la route, positive devant. */
  alongM: number;
}

const wrapPi = (a: number) => {
  let x = (a + Math.PI) % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x - Math.PI;
};

/** Ce que `b` est pour `a` : sur la même route, dans le même sens ou en face, et à quelle distance. */
export function pairOf(a: PassingRider, b: PassingRider): Pair | undefined {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  if (Math.abs(dx) > RANGE_M || Math.abs(dz) > RANGE_M) return undefined;
  const turn = wrapPi(b.heading - a.heading);
  const way = Math.abs(turn) < SAME_WAY_RAD ? 'same' : Math.abs(turn) > FACING_RAD ? 'facing' : undefined;
  if (!way) return undefined; // route qui croise
  // Le cap moyen est celui de la corde d'un virage régulier : l'écart en travers reste nul sur la même route, même courbe.
  const mean = a.heading + (way === 'same' ? turn : wrapPi(turn - Math.PI)) / 2;
  const alongM = dx * Math.cos(mean) + dz * Math.sin(mean);
  if (Math.abs(dx * Math.sin(mean) - dz * Math.cos(mean)) > SAME_ROAD_M) return undefined;
  if (Math.abs(b.y - a.y) > SAME_LEVEL_M + SAME_SLOPE * Math.abs(alongM)) return undefined;
  return { way, alongM };
}

export class PassingPlanner {
  /** Pour chaque coureur, ceux qu'il est en train de doubler (ou à côté de qui il s'est déporté). */
  private readonly passing = new Map<number, Set<number>>();
  private readonly offsets = new Map<number, number>();

  /** Avance de `dtS` secondes ; renvoie l'écart à l'axe de chaque coureur reçu, en m. */
  update(dtS: number, riders: readonly PassingRider[]): ReadonlyMap<number, number> {
    const byId = new Map(riders.map((r) => [r.id, r]));
    this.forget(byId);
    this.release(byId);
    this.start(riders);
    this.shoulder(riders);
    const targets = this.targets(byId);
    const limits = this.limits(riders, targets);

    for (const r of riders) {
      const target = targets.get(r.id)!;
      const now = this.offsets.get(r.id) ?? r.baseM;
      const max = (now > (limits.get(r.id) ?? Infinity) ? MOVE_URGENT_MS : MOVE_MAX_MS) * dtS;
      const step = (target - now) * (1 - Math.exp(-dtS * MOVE_RATE));
      this.offsets.set(r.id, now + Math.max(-max, Math.min(max, step)));
    }
    return this.offsets;
  }

  private forget(byId: ReadonlyMap<number, PassingRider>) {
    for (const id of this.offsets.keys()) if (!byId.has(id)) this.offsets.delete(id);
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
        const p = pairOf(a, b);
        const over =
          p?.way !== 'same' ||
          p.alongM < -CLEAR_M ||
          p.alongM > ANTICIPATE_MAX_M + CLEAR_M ||
          (p.alongM > OVERLAP_M && a.speedMs - b.speedMs < CLOSING_STOP_MS);
        if (over) set.delete(otherId);
      }
      if (!set.size) this.passing.delete(id);
    }
  }

  private start(riders: readonly PassingRider[]) {
    for (const a of riders) {
      for (const b of riders) {
        const closing = a.speedMs - b.speedMs;
        if (a === b || closing <= CLOSING_START_MS || this.linked(a.id, b.id)) continue;
        const p = pairOf(a, b);
        if (p?.way !== 'same') continue;
        const within = Math.max(ANTICIPATE_MIN_M, Math.min(ANTICIPATE_MAX_M, closing * ANTICIPATE_S));
        if (p.alongM > -OVERLAP_M && p.alongM <= within) this.link(a.id, b.id);
      }
    }
  }

  /** Deux dépassements en même temps : si deux coureurs déportés arrivent au même endroit, celui de derrière passe plus à gauche. */
  private shoulder(riders: readonly PassingRider[]) {
    const targets = this.targets(new Map(riders.map((r) => [r.id, r])));
    for (const a of riders) {
      for (const b of riders) {
        if (a === b || !this.passing.has(a.id) || !this.passing.has(b.id) || this.linked(a.id, b.id)) continue;
        if (Math.abs(targets.get(a.id)! - targets.get(b.id)!) >= SHOULDER_M) continue;
        const p = pairOf(a, b);
        if (p?.way !== 'same' || Math.abs(p.alongM) >= OVERLAP_M) continue;
        if (p.alongM > 0 || (p.alongM === 0 && a.id > b.id)) this.link(a.id, b.id);
      }
    }
  }

  private linked(a: number, b: number) {
    return !!(this.passing.get(a)?.has(b) || this.passing.get(b)?.has(a));
  }

  private link(passer: number, passed: number) {
    let set = this.passing.get(passer);
    if (!set) this.passing.set(passer, (set = new Set()));
    set.add(passed);
  }

  /** Place voulue sans contrainte : à gauche de tous ceux qu'on double, eux-mêmes peut-être en train de doubler. */
  private targets(byId: ReadonlyMap<number, PassingRider>): Map<number, number> {
    const out = new Map<number, number>();
    const open = new Set<number>();
    const of = (id: number): number => {
      const known = out.get(id);
      if (known !== undefined) return known;
      let t = byId.get(id)!.baseM;
      open.add(id);
      for (const other of this.passing.get(id) ?? []) if (!open.has(other)) t = Math.max(t, of(other) + PASS_STEP_M);
      open.delete(id);
      out.set(id, t);
      return t;
    };
    for (const id of byId.keys()) of(id);
    return out;
  }

  /**
   * Le compromis : les coureurs liés par des dépassements partagent la même largeur, bornée à gauche (plus tôt si l'un
   * d'eux voit arriver quelqu'un). S'ils débordent, tout le groupe se décale à droite ; s'il n'y a toujours pas la
   * place, ils se resserrent. Réécrit `targets` ; renvoie la limite gauche de chacun.
   */
  private limits(riders: readonly PassingRider[], targets: Map<number, number>): Map<number, number> {
    const parent = new Map(riders.map((r) => [r.id, r.id]));
    const root = (id: number): number => {
      const up = parent.get(id)!;
      if (up === id) return id;
      const top = root(up);
      parent.set(id, top);
      return top;
    };
    for (const [id, set] of this.passing) for (const other of set) parent.set(root(id), root(other));

    const clusters = new Map<number, { ids: number[]; limit: number }>();
    for (const r of riders) {
      const key = root(r.id);
      let c = clusters.get(key);
      if (!c) clusters.set(key, (c = { ids: [], limit: LEFT_FREE_M }));
      c.ids.push(r.id);
      if (this.facing(r, riders)) c.limit = LEFT_ONCOMING_M;
    }

    const limits = new Map<number, number>();
    for (const { ids, limit } of clusters.values()) {
      const wanted = ids.map((id) => targets.get(id)!);
      const lo = Math.min(...wanted);
      const hi = Math.max(...wanted);
      const newLo = Math.max(Math.min(lo, RIGHT_EDGE_M), Math.min(limit, Math.max(RIGHT_EDGE_M, limit - (hi - lo))));
      ids.forEach((id, i) => {
        limits.set(id, limit);
        if (hi <= limit) return;
        targets.set(id, hi === lo ? limit : newLo + ((wanted[i]! - lo) * (limit - newLo)) / (hi - lo));
      });
    }
    return limits;
  }

  private facing(r: PassingRider, riders: readonly PassingRider[]): boolean {
    return riders.some((o) => {
      if (o === r) return false;
      const p = pairOf(r, o);
      return p?.way === 'facing' && p.alongM > -ONCOMING_PASSED_M && p.alongM < Math.max(ONCOMING_MIN_M, (r.speedMs + o.speedMs) * ONCOMING_S);
    });
  }
}
