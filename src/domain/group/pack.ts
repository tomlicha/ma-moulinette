/**
 * La place de chacun dans le peloton d'une séance de groupe (docs/design/groupe.md) : des relais réglés sur l'horloge du
 * groupe, un peloton serré en récupération et étiré à l'effort, les arrêtés à l'arrière. Calcul pur, fait par chaque
 * client à partir de ce que tous connaissent : c'est un placement à l'image, sans effet sur la physique ni sur le réseau.
 *
 * Les relais tournent en boucle : à deux de front, on remonte à gauche et la tête redescend par la droite ; en file, la
 * tête s'écarte et redescend jusqu'à la queue. Un relais se fait en plusieurs temps, pour que personne ne traverse
 * personne. Tant que tout le monde tient sur une rangée, personne ne bouge.
 */
import { WorkoutRunner } from '../workout/runner';
import type { Workout } from '../workout/model';
import { GROUP_FREE_FRACTION } from './group-pace';

/** Durée d'un relais, en s. */
export const RELAY_S = 30;
/** Vitesse à laquelle une place change le long de la route, en m/s. */
export const PACK_ALONG_MS = 2;
/** Vitesse à laquelle une place change en travers, en m/s. */
export const PACK_SIDE_MS = 1.2;
/** Durée d'un temps d'un relais : assez pour avancer d'une rangée ou changer de colonne, en s. */
const SWING_S = 1.6;
/** L'effort qui règle le peloton est la moyenne sur ce temps : des fractions courtes ne le font pas respirer, en s. */
const EFFORT_S = 60;
const EFFORT_SAMPLE_S = 5;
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
  /** Ce qui le désigne d'une image à l'autre : son numéro dans la salle, qui ne change pas quand un autre s'en va. */
  id: number;
  /** Rang d'arrivée dans le groupe, le même chez tous : l'ordre des relais. */
  rank: number;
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

/** L'effort qui règle le peloton : la consigne moyenne de la minute de groupe en cours, la même chez tous. */
export function formationEffort(workout: Workout, ftpW: number, elapsedS: number): number {
  const from = Math.floor(Math.max(0, elapsedS) / EFFORT_S) * EFFORT_S;
  let sum = 0;
  for (let t = EFFORT_SAMPLE_S / 2; t < EFFORT_S; t += EFFORT_SAMPLE_S) sum += packEffort(workout, ftpW, from + t);
  return sum / (EFFORT_S / EFFORT_SAMPLE_S);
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

/**
 * Où en est, `sinceS` secondes après le début d'un relais, celui qui passe de `from` à `to`. À deux de front : la file de
 * droite recule d'abord, puis la tête passe à droite, puis la file de gauche avance, et la queue change de colonne en
 * dernier. En file : la tête s'écarte, les autres avancent pendant qu'elle redescend, et elle rentre une fois à la queue.
 */
function relay(from: PackPlace, to: PackPlace, sinceS: number, abreast: number, gap: number): PackPlace {
  const back = from.alongM - to.alongM; // positif : il recule
  if (abreast === 1) {
    if (sinceS < SWING_S) return back > 0 ? { alongM: from.alongM, sideM: DRIFT_SIDE_M } : from;
    return back > 0 && sinceS < SWING_S + back / PACK_ALONG_MS ? { alongM: to.alongM, sideM: DRIFT_SIDE_M } : to;
  }
  if (from.sideM > 0 && to.sideM < 0) return sinceS < SWING_S ? from : to; // la tête
  // La queue laisse la file de gauche avancer d'un cran avant de se glisser derrière elle.
  if (from.sideM < 0 && to.sideM > 0) return sinceS < 3 * SWING_S ? { alongM: to.alongM - (back === 0 ? gap : 0), sideM: from.sideM } : to;
  return back < 0 && sinceS < 2 * SWING_S ? from : to;
}

/** La place voulue de chacun à `elapsedS`, `alongM` compté depuis la tête (0, puis négatif). */
export function packTargets(riders: readonly PackRider[], elapsedS: number, effort: number): Map<number, PackPlace> {
  const out = new Map<number, PackPlace>();
  const sorted = [...riders].sort((a, b) => a.rank - b.rank);
  const n = sorted.length;
  if (!n) return out;
  const count = sorted.filter((r) => !r.idle).length;
  const abreast = abreastOf(effort, count);
  const gap = rowGap(effort);
  const rows = Math.ceil(count / abreast);
  const places = loop(count, abreast, gap);
  // La rotation compte tous les membres, arrêtés compris : un arrêt ne rebat pas les places des autres.
  const turn = rows > 1 ? Math.floor(Math.max(0, elapsedS) / RELAY_S) : 0;
  const order = (k: number) => [...sorted.slice(k % n), ...sorted.slice(0, k % n)].filter((r) => !r.idle).map((r) => r.id);
  const before = new Map(order(Math.max(0, turn - 1)).map((id, k) => [id, places[k]!]));
  const sinceS = elapsedS - turn * RELAY_S;
  order(turn).forEach((id, k) => out.set(id, turn ? relay(before.get(id)!, places[k]!, sinceS, abreast, gap) : places[k]!));
  // À deux de front en nombre pair, la queue d'un relais prend un moment une rangée de plus : les arrêtés la lui laissent.
  const spare = abreast === 2 && count % 2 === 0 && rows > 1 ? 1 : 0;
  sorted
    .filter((r) => r.idle)
    .forEach((r, i) => out.set(r.id, { alongM: 0 - (rows + spare + i) * gap, sideM: n === 1 ? 0 : IDLE_SIDE_M }));
  return out;
}

/** La place voulue d'un coureur et le bout de route qu'il va parcourir pour la prendre, compté depuis soi. */
interface Wanted {
  sideM: number;
  fromM: number;
  toM: number;
}

/**
 * Personne entre la caméra et soi : qui est derrière, ou va y être, se range à côté, et ceux qu'il croise lui font de la
 * place.
 */
function clearView(places: ReadonlyMap<number, Wanted>, selfId: number): void {
  const mine = places.get(selfId);
  if (!mine) return;
  // En file (dans l'axe de la voie), on se range à droite : la gauche est à la tête qui redescend.
  const away = mine.sideM > -0.2 ? -1 : 1;
  const beside = mine.sideM + away * BEHIND_CLEAR_M;
  const others = [...places].filter(([id]) => id !== selfId).map(([, place]) => place);
  const behind = (p: Wanted) => Math.min(p.fromM, p.toM) < -BEHIND_M;
  const moved = new Set(others.filter((p) => behind(p) && Math.abs(p.sideM - mine.sideM) < BEHIND_CLEAR_M - 1e-9));
  for (const p of moved) p.sideM = beside;
  const meets = (a: Wanted, b: Wanted) => Math.max(Math.min(a.fromM, a.toM), Math.min(b.fromM, b.toM)) - Math.min(Math.max(a.fromM, a.toM), Math.max(b.fromM, b.toM)) < LENGTH_M;
  for (const p of others) {
    if (moved.has(p)) continue;
    const crowded = [...moved].some((m) => meets(p, m) && Math.abs(p.sideM - m.sideM) < SHOULDER_M);
    if (crowded) p.sideM = Math.max(RIGHT_M, Math.min(LEFT_M, beside + away * (SHOULDER_M + 0.1)));
  }
}

/** Le peloton vu par un coureur, d'une image à l'autre : chacun glisse vers sa place, en long et en travers. */
export class Pack {
  private readonly at = new Map<number, PackPlace>();

  /** Avance de `dtS` secondes ; les places de tous, `alongM` compté depuis `selfId` (le sien vaut 0). */
  update(dtS: number, riders: readonly PackRider[], selfId: number, elapsedS: number, effort: number): ReadonlyMap<number, PackPlace> {
    const targets = packTargets(riders, elapsedS, effort);
    for (const id of this.at.keys()) if (!targets.has(id)) this.at.delete(id);
    const first = this.at.size === 0;
    const selfBefore = this.at.get(selfId)?.alongM;
    const gap = rowGap(effort);
    const glide = (from: number, to: number, rate: number) => from + Math.max(-rate * dtS, Math.min(rate * dtS, to - from));
    const along = new Map<number, number>();
    const wanted = new Map<number, Wanted>();
    for (const [id, target] of targets) {
      // Un nouveau venu part d'à côté de soi ; au tout premier appel, chacun est déjà à sa place.
      const from = this.at.get(id)?.alongM ?? (first ? target.alongM : (selfBefore ?? target.alongM));
      const now = glide(from, target.alongM, PACK_ALONG_MS);
      along.set(id, now);
      wanted.set(id, { sideM: now - target.alongM > gap + 0.1 ? DRIFT_SIDE_M : target.sideM, fromM: now, toM: target.alongM });
    }
    // Qui va se trouver derrière moi s'écarte avant d'y être : la vue se dégage sur les places voulues, puis on y glisse.
    const mine = along.get(selfId) ?? 0;
    for (const place of wanted.values()) {
      place.fromM -= mine;
      place.toM -= mine;
    }
    clearView(wanted, selfId);
    const out = new Map<number, PackPlace>();
    for (const [id, { sideM }] of wanted) {
      const side = glide(this.at.get(id)?.sideM ?? sideM, sideM, PACK_SIDE_MS);
      this.at.set(id, { alongM: along.get(id)!, sideM: side });
      out.set(id, { alongM: along.get(id)! - mine, sideM: side });
    }
    return out;
  }
}
