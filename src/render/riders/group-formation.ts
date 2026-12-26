/**
 * Le peloton d'une séance de groupe (docs/design/groupe.md) : tous rejouent la même simulation, ses membres sont donc au
 * même point que moi. On les place à partir de **ma** position, à la place que leur donne le peloton (`domain/group/pack`),
 * sans lire la leur sur le réseau : ni retard, ni gigue, ni à-coups.
 */
import type { PackZone } from '../../domain/group/effort-zone';
import type { JourneyPoint } from '../../domain/course/track';
import { DEFAULT_LOOK } from '../../domain/progress/wardrobe/look';
import { DRIFT_DISTANCE_M } from '../../domain/group/drift';
import { IDLE_POWER_W } from '../../domain/group/follow';
import { formationEffort, Pack, type PackRider } from '../../domain/group/pack';
import type { Workout } from '../../domain/workout/model';
import type { RemoteRiderView } from '../../infra/net/world-client';
import { clearOfCamera, IN_FRAME_M } from '../core/chase-pack';

/** Ce que la vue sait de la séance de groupe qui roule. */
export interface PackInfo {
  /** Temps écoulé depuis le départ du groupe, en s : l'horloge des relais. */
  elapsedS: number;
  /** Mon rang d'arrivée parmi les membres. */
  selfRank: number;
  /** Mon numéro dans la salle : il ne change pas quand un autre quitte le groupe, contrairement aux rangs. */
  selfSlot: number;
  workout: Workout;
  /** La FTP du groupe : celle dont la séance donne l'allure. */
  ftpW: number;
  /** Ma place selon mon effort ; absente : dedans. */
  selfZone?: PackZone;
}

export interface Formation {
  riders: readonly RemoteRiderView[];
  /** Ma place en travers, en m depuis ma voie (positif à gauche). */
  selfSideM: number;
  /** Quelqu'un roule juste derrière moi : la caméra recule pour le montrer. */
  behind: boolean;
  /** Ma place selon mon effort, en séance de groupe. */
  selfZone?: PackZone;
}

/** Sans pédaler ce temps, on glisse à l'arrière ; une roue libre plus courte ne change rien, en s. */
const IDLE_AFTER_S = 3;
/** Plus loin derrière que cela, un coureur fait reculer la caméra (s'il reste dans son champ : `IN_FRAME_M`), en m. */
const BEHIND_M = 0.5;
/** Numéros des coureurs virtuels : loin de ceux que la salle donne en pratique. */
const VIRTUAL_SLOT = 60_000;
/** Hors groupe, les coureurs virtuels roulent au tempo. */
const VIRTUAL_EFFORT = 0.75;
const VIRTUAL_POWER_W = 150;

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
  const riding = speedMs > 0.3;
  return Array.from({ length: virtual }, (_, i) => ({
    slot: VIRTUAL_SLOT + i,
    name: `Virtuel ${i + 1}`,
    groupRank: members + i,
    d: 0,
    point: at,
    gradePct: 0,
    speedMs,
    cadenceRpm: riding ? 76 + ((i * 7) % 18) : 0, // les jambes ne tournent pas à l'unisson
    powerW: riding ? VIRTUAL_POWER_W : 0,
    riding,
    figure: i % 3 === 1 ? 'f' : 'm', // un tiers de femmes : le peloton les montre aussi
    sport: 'bike',
    outfit: DEFAULT_LOOK.outfit,
    activity: 'group',
  }));
}

export class GroupFormation {
  private pack = new Pack();
  private readonly stillS = new Map<number, number>();
  private grouped = false;
  private virtualS = 0;
  private effort?: { workout: Workout; minute: number; value: number };

  /**
   * `riders` avec les membres du groupe (`groupRank` de 0 ou plus) replacés autour de moi, qui suis à `self.dist` sur mon
   * trajet. Un membre que le réseau montre loin (arrivé en retard, route ratée) reste où il est. `info` absent : hors
   * séance de groupe, seuls les coureurs virtuels forment un peloton avec moi.
   */
  update(
    dtS: number,
    riders: readonly RemoteRiderView[],
    self: { dist: number; speedMs: number; powerW: number },
    info: PackInfo | undefined,
    pointAt: (d: number) => JourneyPoint,
  ): Formation {
    if (!info && !virtual) {
      this.forget();
      return { riders, selfSideM: 0, behind: false };
    }
    // D'une séance de groupe aux seuls coureurs virtuels, les numéros ne veulent plus dire la même chose.
    if (this.grouped !== !!info) this.forget();
    this.grouped = !!info;
    const me = pointAt(self.dist);
    const selfId = info ? info.selfSlot : -1;
    const selfRank = info ? info.selfRank : -1;
    const members = info ? Math.max(selfRank, ...riders.map((r) => r.groupRank ?? -1)) + 1 : 0;
    const all = [...riders, ...virtualRiders(members, self.speedMs, me)];
    const inPack = all.filter(
      (r) => r.groupRank !== undefined && r.groupRank >= 0 && Math.hypot(r.point.x - me.x, r.point.z - me.z) <= DRIFT_DISTANCE_M,
    );

    const packed: PackRider[] = [{ id: selfId, rank: selfRank, idle: this.idle(selfId, self.powerW <= IDLE_POWER_W, dtS), zone: info?.selfZone }];
    for (const r of inPack) packed.push({ id: r.slot, rank: r.groupRank!, idle: this.idle(r.slot, !r.riding || r.powerW <= IDLE_POWER_W, dtS), zone: r.zone });

    this.virtualS += dtS;
    const elapsedS = info ? info.elapsedS : this.virtualS;
    const places = this.pack.update(dtS, packed, selfId, elapsedS, info ? this.effortOf(info) : VIRTUAL_EFFORT);

    let behind = false;
    const own = new Set(inPack);
    const placed = all.map((r) => {
      if (!own.has(r)) return r;
      const { alongM, sideM } = places.get(r.slot)!;
      behind ||= alongM < -BEHIND_M && alongM >= -IN_FRAME_M;
      // Ma vitesse, pas la sienne propre : un écart déclencherait les dépassements, qui déferaient les places.
      return { ...r, point: along(pointAt, self.dist + clearOfCamera(alongM)), speedMs: self.speedMs, sideM, inPack: true as const };
    });
    return { riders: placed, selfSideM: places.get(selfId)!.sideM, behind, selfZone: info?.selfZone };
  }

  private forget(): void {
    this.pack = new Pack();
    this.stillS.clear();
    this.virtualS = 0;
    this.effort = undefined;
  }

  private idle(id: number, still: boolean, dtS: number): boolean {
    const forS = still ? (this.stillS.get(id) ?? 0) + dtS : 0;
    this.stillS.set(id, forS);
    return forS >= IDLE_AFTER_S;
  }

  /** L'effort qui règle le peloton, relu une fois par minute de groupe et non à chaque image. */
  private effortOf({ workout, ftpW, elapsedS }: PackInfo): number {
    const minute = Math.floor(Math.max(0, elapsedS) / 60);
    if (this.effort?.workout !== workout || this.effort.minute !== minute) {
      this.effort = { workout, minute, value: formationEffort(workout, ftpW, elapsedS) };
    }
    return this.effort.value;
  }
}

/** Le point du trajet à `d` ; avant son début (les rangs de derrière au départ), dans le prolongement de la route. */
function along(pointAt: (d: number) => JourneyPoint, d: number): JourneyPoint {
  if (d >= 0) return pointAt(d);
  const start = pointAt(0);
  return { ...start, x: start.x + d * Math.cos(start.heading), z: start.z + d * Math.sin(start.heading) };
}
