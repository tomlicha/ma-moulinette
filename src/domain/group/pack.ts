/**
 * La place de chacun dans le peloton d'une séance de groupe (docs/design/groupe.md) : des relais réglés sur l'horloge du
 * groupe, un peloton serré en récupération et étiré à l'effort, les arrêtés à l'arrière. Calcul pur, fait par chaque
 * client à partir de ce que tous connaissent : c'est un placement à l'image, sans effet sur la physique ni sur le réseau.
 *
 * Les relais tournent en boucle : à deux de front, on remonte à gauche et la tête redescend par la droite ; en file, la
 * tête s'écarte et redescend jusqu'à la queue. Tant que tout le monde tient sur une rangée, personne ne bouge.
 */
import { WorkoutRunner } from '../workout/runner';
import type { Workout } from '../workout/model';
import { GROUP_FREE_FRACTION } from './group-pace';

/** Durée d'un relais, en s. */
export const RELAY_S = 30;
/** Vitesse à laquelle une place change le long de la route, en m/s. */
export const PACK_ALONG_MS = 2;
/** Écart en travers sous lequel un coureur placé derrière soi boucherait la vue, en m. */
export const BEHIND_CLEAR_M = 1;

/** Jusqu'à cet effort (part de la FTP), on récupère : serré, deux de front. Au-delà du second, en file. */
const EASY = 0.65;
const HARD = 0.9;
/** Au-delà de ce nombre, la file à l'effort se double : le peloton resterait sinon interminable. */
const BIG = 12;
/** Écart entre deux rangées, en m : en récupération, au tempo, à l'effort. */
const ROW_EASY_M = 2.2;
const ROW_M = 2.6;
const ROW_HARD_M = 3.2;
/** Les deux colonnes, en m depuis la voie (positif à gauche). */
const PAIR_M = 0.6;
const IDLE_SIDE_M = -1;
/** Par où redescend celui qui recule de plus d'une rangée. */
const DRIFT_SIDE_M = 1.2;
const LEFT_M = 1.2;
const RIGHT_M = -1.3;
/** Plus loin derrière soi que cela, un coureur est entre la caméra et soi, en m. */
const BEHIND_M = 0.5;
/** Deux coureurs plus proches que cela en long et en travers se recouvrent, en m. */
const LENGTH_M = 1.8;
const SHOULDER_M = 0.8;

export interface PackRider {
  /** Rang d'arrivée dans le groupe : le même chez tous. */
  id: number;
  /** Ne pédale plus. */
  idle: boolean;
}

export interface PackPlace {
  /** En m le long de la route, positif devant. */
  alongM: number;
  /** En m depuis la voie, positif à gauche. */
  sideM: number;
}

/** L'effort demandé à `elapsedS`, en part de la FTP du groupe. */
export function packEffort(workout: Workout, ftpW: number, elapsedS: number): number {
  const s = new WorkoutRunner(workout, ftpW, 1).seek(elapsedS);
  if (s.done) return GROUP_FREE_FRACTION;
  const watts = s.targetRangeW ? (s.targetRangeW.fromW + s.targetRangeW.toW) / 2 : s.targetW;
  return watts === undefined ? GROUP_FREE_FRACTION : watts / ftpW;
}

const rowGap = (effort: number) => (effort > HARD ? ROW_HARD_M : effort > EASY ? ROW_M : ROW_EASY_M);

/** Combien de front : deux en récupération, deux au tempo à partir de trois, un seul à l'effort sauf grand groupe. */
function abreastOf(effort: number, count: number): number {
  const wanted = effort <= EASY ? 2 : effort <= HARD ? (count >= 3 ? 2 : 1) : count > BIG ? 2 : 1;
  return Math.max(1, Math.min(wanted, count));
}

/** Les places de `count` coureurs, dans l'ordre de la boucle des relais : colonne de gauche vers l'arrière, droite vers l'avant. */
function loop(count: number, abreast: number, gap: number): PackPlace[] {
  const slots = Array.from({ length: count }, (_, k) => ({
    row: Math.floor(k / abreast),
    column: k % abreast,
  }));
  slots.sort((a, b) => a.column - b.column || (a.column ? b.row - a.row : a.row - b.row));
  return slots.map(({ row, column }) => ({ alongM: 0 - row * gap, sideM: abreast === 1 ? 0 : column ? -PAIR_M : PAIR_M }));
}

/** La place voulue de chacun à `elapsedS`, `alongM` compté depuis la tête (0, puis négatif). */
export function packTargets(riders: readonly PackRider[], elapsedS: number, effort: number): Map<number, PackPlace> {
  const out = new Map<number, PackPlace>();
  const sorted = [...riders].sort((a, b) => a.id - b.id);
  const n = sorted.length;
  if (!n) return out;
  const active = sorted.filter((r) => !r.idle);
  const abreast = abreastOf(effort, active.length);
  const gap = rowGap(effort);
  const rows = Math.ceil(active.length / abreast);
  // La rotation compte tous les membres, arrêtés compris : un arrêt ne rebat pas les places des autres.
  const turn = rows > 1 ? Math.floor(Math.max(0, elapsedS) / RELAY_S) % n : 0;
  const turned = [...sorted.slice(turn), ...sorted.slice(0, turn)];
  const places = loop(active.length, abreast, gap);
  turned.filter((r) => !r.idle).forEach((r, k) => out.set(r.id, places[k]!));
  turned
    .filter((r) => r.idle)
    .forEach((r, i) => out.set(r.id, { alongM: 0 - (rows + i) * gap, sideM: n === 1 ? 0 : IDLE_SIDE_M }));
  return out;
}

/** Personne entre la caméra et soi : derrière, on se range à côté, et le voisin de rangée lui fait de la place. */
function clearView(places: ReadonlyMap<number, PackPlace>, selfId: number): void {
  const mine = places.get(selfId);
  if (!mine) return;
  const away = mine.sideM > 0 ? -1 : 1;
  const beside = mine.sideM + away * BEHIND_CLEAR_M;
  const others = [...places].filter(([id]) => id !== selfId).map(([, place]) => place);
  const moved = new Set(others.filter((p) => p.alongM < -BEHIND_M && Math.abs(p.sideM - mine.sideM) < BEHIND_CLEAR_M - 1e-9));
  for (const p of moved) p.sideM = beside;
  for (const p of others) {
    if (moved.has(p)) continue;
    const crowded = [...moved].some((m) => Math.abs(p.alongM - m.alongM) < LENGTH_M && Math.abs(p.sideM - m.sideM) < SHOULDER_M);
    if (crowded) p.sideM = Math.max(RIGHT_M, Math.min(LEFT_M, beside + away * (SHOULDER_M + 0.1)));
  }
}

/** Le peloton vu par un coureur, d'une image à l'autre : chacun glisse vers sa place. */
export class Pack {
  private readonly along = new Map<number, number>();

  /** Avance de `dtS` secondes ; les places de tous, `alongM` compté depuis `selfId` (le sien vaut 0). */
  update(dtS: number, riders: readonly PackRider[], selfId: number, elapsedS: number, effort: number): ReadonlyMap<number, PackPlace> {
    const targets = packTargets(riders, elapsedS, effort);
    for (const id of this.along.keys()) if (!targets.has(id)) this.along.delete(id);
    const first = this.along.size === 0;
    const before = this.along.get(selfId);
    const step = PACK_ALONG_MS * dtS;
    const gap = rowGap(effort);
    const out = new Map<number, PackPlace>();
    for (const [id, target] of targets) {
      // Un nouveau venu part d'à côté de soi ; au tout premier appel, chacun est déjà à sa place.
      const from = this.along.get(id) ?? (first ? target.alongM : (before ?? target.alongM));
      const at = from + Math.max(-step, Math.min(step, target.alongM - from));
      this.along.set(id, at);
      out.set(id, { alongM: at, sideM: at - target.alongM > gap + 0.1 ? DRIFT_SIDE_M : target.sideM });
    }
    const mine = this.along.get(selfId) ?? 0;
    for (const place of out.values()) place.alongM -= mine;
    clearView(out, selfId);
    return out;
  }
}
