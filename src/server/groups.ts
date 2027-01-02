import type { GroupClosedReason, GroupMember, GroupState, GroupSummary } from '../infra/net/group-protocol';
import { totalDurationS, type Workout } from '../domain/workout/model';
import { readWireWorkout } from '../domain/workout/wire';

/** Un groupe ne peut pas démarrer plus tôt que cela, ni plus tard : de quoi se réunir, sans réserver la salle pour la journée. */
export const MIN_START_IN_S = 30;
export const MAX_START_IN_S = 30 * 60;
/** Délai du départ quand le créateur choisit « Partir maintenant », en s. */
export const START_NOW_IN_S = 10;
/** Coureurs dans un même groupe. */
export const MAX_MEMBERS = 30;
/** Groupes ouverts en même temps dans la salle. */
export const MAX_GROUPS = 50;
/** Un groupe reste ouvert ce temps après la fin de sa séance (les derniers arrivés finissent), en ms. */
const GRACE_MS = 10 * 60_000;
/**
 * Un coureur dont la connexion tombe garde sa place (et son rang de créateur) ce temps, en ms : de quoi se reconnecter, un
 * iPhone qui se réveille ou un trou de réseau, sans perdre le groupe (docs/design/groupe.md, « Déconnexion pendant la séance »).
 * Passé ce délai, il en sort comme s'il était parti.
 */
export const AWAY_GRACE_MS = 10 * 60_000;

interface Group {
  id: string;
  name: string;
  by?: string;
  workout: Workout;
  courseId: string;
  t0: number;
  durationS: number;
  /** L'allure du groupe : la FTP et la masse du créateur à la création. */
  ftpW: number;
  massKg: number;
  /** Coureurs du groupe, dans l'ordre d'arrivée : le premier est le créateur, ou le plus ancien s'il est parti. */
  members: Map<number, string>;
  /** Les choix du créateur aux carrefours : rang de la route → numéro de l'option. */
  routes: Map<number, number>;
  /** Le rendez-vous du calendrier dont c'est la salle d'attente : l'heure ne s'avance pas. */
  eventId?: string;
  /** Rendez-vous « amis » : les seuls comptes qui le voient et y entrent. */
  allowed?: string[];
}

/** Ce qu'il faut d'un rendez-vous pour ouvrir son groupe. */
export interface EventGroup {
  id: string;
  name: string;
  workout: Workout;
  courseId: string;
  t0: number;
  ftpW: number;
  massKg: number;
  allowed?: string[];
}

/** Le nom d'un groupe, d'après qui l'ouvre et ce qu'on y fait. */
const groupName = (workout: Workout, who: string) => `${workout.freeRide ? 'Balade' : 'Séance'} de ${who}`;

const admits = (g: Group, userId: string | undefined) => !g.allowed || (userId !== undefined && g.allowed.includes(userId));

/** Choix mémorisés au plus par groupe : un trajet de séance ne compte pas autant de carrefours. */
const MAX_ROUTES = 2000;

/** Un groupe tel qu'on le range pour survivre à un redémarrage du Durable Object : de simples données JSON. */
export interface GroupSnapshot {
  id: string;
  name: string;
  /** Absent d'un groupe rangé avant qu'on le garde. */
  by?: string;
  workout: Workout;
  courseId: string;
  t0: number;
  durationS: number;
  ftpW: number;
  massKg: number;
  /** `[numéro, nom]` dans l'ordre d'arrivée. */
  members: [number, string][];
  /** `[rang de la route, option]`. */
  routes: [number, number][];
  /** Les membres dont la connexion est tombée : `[numéro, compte, fin du délai de grâce]`. */
  away?: [number, string, number][];
  eventId?: string;
  allowed?: string[];
}

/**
 * Où les groupes sont rangés à chaque changement (le stockage du Durable Object). Sans lui, un redémarrage de l'objet les
 * oublierait alors que les coureurs, eux, restent connectés. `next` : le prochain numéro de groupe, rangé aussi pour qu'un
 * numéro ne serve pas deux fois.
 */
export interface GroupStore {
  save(group: GroupSnapshot, next: number): void;
  remove(id: string, next: number): void;
}

export type Joined = { ok: true; group: GroupState; left?: string } | { ok: false; reason: GroupClosedReason };

/**
 * Les séances de groupe ouvertes dans la salle : qui y est, quand elles démarrent. Pure donnée, sans réseau ni horloge propre :
 * `Room` donne l'heure et envoie les messages. Un coureur est dans un seul groupe à la fois.
 */
export class Groups {
  private readonly groups = new Map<string, Group>();
  private readonly of = new Map<number, string>();
  /** Les coureurs absents (connexion tombée) : leur numéro reste réservé et leur place gardée jusqu'à `until`. */
  private readonly away = new Map<number, { userId: string; until: number }>();
  private next = 1;

  constructor(private readonly store?: GroupStore) {}

  /** Crée un groupe dont `leader` est le premier membre, et le lui fait rejoindre. */
  create(leader: GroupMember, workout: Workout, courseId: string, startInS: number, nowMs: number, ref: { ftpW: number; massKg: number }): Joined {
    if (this.groups.size >= MAX_GROUPS) return { ok: false, reason: 'full' };
    const clamped = Math.min(MAX_START_IN_S, Math.max(MIN_START_IN_S, Math.round(startInS)));
    const id = `g${this.next++}`;
    const group: Group = {
      id,
      name: groupName(workout, leader.name),
      by: leader.name,
      workout,
      courseId,
      t0: nowMs + clamped * 1000,
      durationS: totalDurationS(workout),
      ftpW: ref.ftpW,
      massKg: ref.massKg,
      members: new Map(),
      routes: new Map(),
    };
    this.groups.set(id, group);
    return this.join(leader, id);
  }

  /**
   * La salle d'attente du rendez-vous `event` : la rejoint, ou l'ouvre (à l'identique si elle s'est vidée). Le premier arrivé
   * mène ; le créateur (`isCreator`) reprend la main s'il arrive avant le départ.
   */
  openEvent(who: GroupMember, event: EventGroup, isCreator: boolean, nowMs: number): Joined {
    let group = [...this.groups.values()].find((g) => g.eventId === event.id);
    if (!group) {
      if (this.groups.size >= MAX_GROUPS) return { ok: false, reason: 'full' };
      const id = `g${this.next++}`;
      group = {
        id,
        name: groupName(event.workout, event.name),
        by: event.name,
        workout: event.workout,
        courseId: event.courseId,
        t0: event.t0,
        durationS: totalDurationS(event.workout),
        ftpW: event.ftpW,
        massKg: event.massKg,
        members: new Map(),
        routes: new Map(),
        eventId: event.id,
      };
      this.groups.set(id, group);
    }
    group.allowed = event.allowed;
    const joined = this.join(who, group.id);
    if (!joined.ok || !isCreator || nowMs >= group.t0) return joined;
    group.members = new Map([[who.slot, who.name], ...[...group.members].filter(([slot]) => slot !== who.slot)]);
    this.saved(group);
    return { ...joined, group: this.state(group) };
  }

  /** Ferme la salle d'un rendez-vous annulé ; rend ses membres, à prévenir. */
  closeEvent(eventId: string): { id: string; members: number[] } | undefined {
    const g = [...this.groups.values()].find((x) => x.eventId === eventId);
    return g && this.close(g);
  }

  /** `who` rejoint le groupe `id` ; il quitte celui où il était. */
  join(who: GroupMember, id: string): Joined {
    const group = this.groups.get(id);
    if (!group || !admits(group, who.uid)) return { ok: false, reason: 'unknown' };
    if (group.members.size >= MAX_MEMBERS && !group.members.has(who.slot)) return { ok: false, reason: 'full' };
    const before = this.of.get(who.slot);
    if (before !== undefined && before !== id) this.leave(who.slot);
    group.members.set(who.slot, who.name);
    this.of.set(who.slot, id);
    this.saved(group);
    return { ok: true, group: this.state(group), ...(before !== undefined && before !== id ? { left: before } : {}) };
  }

  /** `slot` quitte son groupe. Renvoie le groupe quitté et ce qu'il en reste (`undefined` : plus personne, le groupe est fermé). */
  leave(slot: number): { id: string; members?: GroupMember[]; leader?: number } | undefined {
    const id = this.of.get(slot);
    if (id === undefined) return undefined;
    this.of.delete(slot);
    this.away.delete(slot);
    const group = this.groups.get(id);
    if (!group) return undefined;
    group.members.delete(slot);
    if (group.members.size === 0) {
      this.groups.delete(id);
      this.store?.remove(id, this.next);
      return { id };
    }
    this.saved(group);
    return { id, members: this.members(group), leader: this.leader(group)! };
  }

  /** La connexion de `slot` est tombée : il garde sa place jusqu'à `until`. `false` : il n'était dans aucun groupe. */
  suspend(slot: number, userId: string, until: number): boolean {
    const group = this.groups.get(this.of.get(slot) ?? '');
    if (!group) return false;
    this.away.set(slot, { userId, until });
    this.saved(group);
    return true;
  }

  /** Ce numéro est la place d'un coureur absent : la salle ne doit pas le donner à quelqu'un d'autre. */
  isReserved(slot: number): boolean {
    return this.away.has(slot);
  }

  /**
   * Le coureur de ce compte, revenu avec un nouveau numéro, retrouve sa place dans le groupe `id` : même rang (donc créateur
   * s'il l'était), même séance. Refusé si le groupe n'existe plus ou si sa place a été rendue (délai passé, départ voulu).
   */
  resume(userId: string, id: string, slot: number, name: string): Joined {
    const group = this.groups.get(id);
    const old = group && [...this.away].find(([s, a]) => a.userId === userId && this.of.get(s) === id)?.[0];
    if (!group || old === undefined) return { ok: false, reason: 'unknown' };
    const elsewhere = this.of.get(slot);
    if (elsewhere !== undefined && elsewhere !== id) this.leave(slot);
    const members = new Map<number, string>();
    for (const [s, n] of group.members) members.set(s === old ? slot : s, s === old ? name : n);
    group.members = members;
    this.of.delete(old);
    this.away.delete(old);
    this.of.set(slot, id);
    this.saved(group);
    return { ok: true, group: this.state(group) };
  }

  /** Rend la place des absents de ce compte (il rejoint ou crée un autre groupe : l'ancienne place ne doit pas traîner). */
  release(userId: string): { id: string; members?: GroupMember[]; leader?: number }[] {
    return [...this.away].filter(([, a]) => a.userId === userId).map(([slot]) => this.leave(slot)).filter((l) => l !== undefined);
  }

  /** Rend la place des absents dont le délai est passé. Renvoie ce qu'il reste de chaque groupe touché (pour avertir les autres). */
  expireAway(nowMs: number): { id: string; members?: GroupMember[]; leader?: number }[] {
    return [...this.away].filter(([, a]) => a.until <= nowMs).map(([slot]) => this.leave(slot)).filter((l) => l !== undefined);
  }

  /** Le numéro du créateur du groupe : le plus ancien membre encore là. */
  leader(group: string | Group): number | undefined {
    const g = typeof group === 'string' ? this.groups.get(group) : group;
    return g?.members.keys().next().value;
  }

  /**
   * Le créateur choisit l'option `index` à la route `leg`. Refusé de tout autre coureur. Renvoie le groupe où le choix compte
   * (pour le diffuser), `undefined` s'il est refusé. Un nouveau choix pour la même route remplace l'ancien : le créateur peut
   * changer d'avis tant que son propre écran le laisse faire.
   */
  route(slot: number, leg: number, index: number): string | undefined {
    const id = this.of.get(slot);
    const g = id ? this.groups.get(id) : undefined;
    if (!g || this.leader(g) !== slot) return undefined;
    if (!g.routes.has(leg) && g.routes.size >= MAX_ROUTES) return undefined;
    g.routes.set(leg, index);
    this.saved(g);
    return g.id;
  }

  /** « Partir maintenant » : le créateur seul ramène le départ à `START_NOW_IN_S` secondes ; sans effet s'il en reste moins. */
  startNow(slot: number, nowMs: number): { id: string; t0: number } | undefined {
    const g = this.groups.get(this.of.get(slot) ?? '');
    if (!g || g.eventId !== undefined || this.leader(g) !== slot || g.t0 - nowMs <= START_NOW_IN_S * 1000) return undefined;
    g.t0 = nowMs + START_NOW_IN_S * 1000;
    this.saved(g);
    return { id: g.id, t0: g.t0 };
  }

  /** Ce coureur est dans une balade. */
  isFreeRide(slot: number): boolean {
    return this.groups.get(this.of.get(slot) ?? '')?.workout.freeRide === true;
  }

  groupOf(slot: number): string | undefined {
    return this.of.get(slot);
  }

  members(group: string | Group): GroupMember[] {
    const g = typeof group === 'string' ? this.groups.get(group) : group;
    return g ? [...g.members].map(([slot, name]) => ({ slot, name })) : [];
  }

  /** Les groupes ouverts, les plus proches du départ d'abord. */
  summaries(userId?: string): GroupSummary[] {
    return [...this.groups.values()]
      .filter((g) => admits(g, userId))
      .sort((a, b) => a.t0 - b.t0)
      .map((g) => ({ id: g.id, name: g.name, ...(g.by !== undefined && { by: g.by }), workoutName: g.workout.name, courseId: g.courseId, t0: g.t0, durationS: g.durationS, count: g.members.size, ...(g.workout.freeRide && { freeRide: true as const }) }));
  }

  /** Les groupes dont la séance est finie depuis assez longtemps disparaissent ; leurs membres en sont avertis par l'appelant. */
  expire(nowMs: number): { id: string; members: number[] }[] {
    const closed: { id: string; members: number[] }[] = [];
    for (const g of [...this.groups.values()]) {
      if (nowMs <= g.t0 + g.durationS * 1000 + GRACE_MS) continue;
      closed.push(this.close(g));
    }
    return closed;
  }

  private close(g: Group): { id: string; members: number[] } {
    const members = [...g.members.keys()];
    for (const slot of members) {
      this.of.delete(slot);
      this.away.delete(slot);
    }
    this.groups.delete(g.id);
    this.store?.remove(g.id, this.next);
    return { id: g.id, members };
  }

  /**
   * Reprend les groupes rangés avant un redémarrage. `alive` dit si un coureur est toujours connecté (ses connexions ont
   * survécu, pas forcément tous) : les autres sont retirés des groupes, et un groupe vide disparaît. Une donnée illisible est
   * ignorée plutôt que de faire échouer le réveil.
   */
  restore(snapshots: readonly GroupSnapshot[], next: number, alive: (slot: number) => boolean): void {
    this.next = Math.max(this.next, next);
    for (const s of snapshots) {
      const workout = readWireWorkout(s.workout);
      const away = new Map((Array.isArray(s.away) ? s.away : []).map(([slot, userId, until]) => [slot, { userId, until }] as const));
      const members = (Array.isArray(s.members) ? s.members : []).filter(([slot]) => alive(slot) || away.has(slot));
      if (!workout || typeof s.id !== 'string' || members.length === 0) {
        if (typeof s.id === 'string') this.store?.remove(s.id, this.next);
        continue;
      }
      const group: Group = {
        id: s.id,
        name: s.name,
        ...(typeof s.by === 'string' && { by: s.by }),
        workout,
        courseId: s.courseId,
        t0: s.t0,
        durationS: s.durationS,
        ftpW: s.ftpW,
        massKg: s.massKg,
        members: new Map(members),
        routes: new Map(Array.isArray(s.routes) ? s.routes : []),
        ...(typeof s.eventId === 'string' && { eventId: s.eventId }),
        ...(Array.isArray(s.allowed) && { allowed: s.allowed }),
      };
      this.groups.set(group.id, group);
      for (const [slot] of members) {
        this.of.set(slot, group.id);
        const gone = away.get(slot);
        if (gone && !alive(slot)) this.away.set(slot, gone);
      }
      const n = Number(/^g(\d+)$/.exec(group.id)?.[1]);
      if (Number.isFinite(n)) this.next = Math.max(this.next, n + 1);
      if (members.length !== s.members.length) this.saved(group); // des coureurs sont partis pendant l'arrêt
    }
  }

  private saved(g: Group): void {
    this.store?.save(
      { id: g.id, name: g.name, ...(g.by !== undefined && { by: g.by }), workout: g.workout, courseId: g.courseId, t0: g.t0, durationS: g.durationS, ftpW: g.ftpW, massKg: g.massKg, members: [...g.members], routes: [...g.routes], away: this.awayOf(g), ...(g.eventId !== undefined && { eventId: g.eventId }), ...(g.allowed && { allowed: g.allowed }) },
      this.next,
    );
  }

  private awayOf(g: Group): [number, string, number][] {
    return [...this.away].filter(([slot]) => g.members.has(slot)).map(([slot, a]) => [slot, a.userId, a.until]);
  }

  private state(g: Group): GroupState {
    return { id: g.id, name: g.name, ...(g.by !== undefined && { by: g.by }), workout: g.workout, courseId: g.courseId, t0: g.t0, members: this.members(g), ftpW: g.ftpW, massKg: g.massKg, leader: this.leader(g)!, routes: [...g.routes], ...(g.eventId !== undefined && { eventId: g.eventId }) };
  }
}
