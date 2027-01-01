/**
 * Les rendez-vous de groupe (`/api/events`, docs/superpowers/specs/2026-12-23-calendrier-design.md) : une séance programmée à
 * une heure dite, à laquelle on s'inscrit. La salle en direct les relit pour ouvrir leur salle d'attente (`createRoomEvents`).
 *
 *   GET  /api/events                 → { events } : ceux que je vois, à venir ou en cours
 *   POST /api/events { create: { workout, courseId, startAt, visibility, ftpW, massKg } }
 *   POST /api/events { join: id } · { leave: id } · { cancel: id }   → { events }
 *   POST /api/events { invite: { id, userId } } · { decline: id }    → { events }
 *
 * Inviter : un ami qu'on a ajouté, à un rendez-vous pas fini ; trente fois au plus par rendez-vous. L'invité lit `invitedBy` ;
 * quand il s'en désinscrit, l'invitation est oubliée. « Non merci » (`decline`) la refuse : il lit `declined`, plus `invitedBy`,
 * et qui invite n'en sait rien. Pas de notification : il la voit en ouvrant l'application.
 *
 * « Visible par mes amis » : le créateur et ceux qu'il a ajoutés. Un rendez-vous annulé reste montré « Annulé » à ses inscrits
 * jusqu'à son heure. La FTP et la masse du créateur ne sortent jamais dans la liste.
 */
import type { Workout } from '../domain/workout/model';
import { totalDurationS } from '../domain/workout/model';
import { readWireWorkout } from '../domain/workout/wire';
import { GROUP_FTP_RANGE_W, GROUP_MASS_RANGE_KG, MAX_COURSE_ID_CHARS, MAX_CREATE_CHARS } from '../infra/net/group-protocol';
import type { GroupEvent } from '../infra/net/events-protocol';
import { EVENTS_PATH, isEventId, isVisibility, MAX_AHEAD_MS, MAX_INVITED, MAX_REGISTERED, MAX_UPCOMING, MIN_AHEAD_MS, roomWindow, type EventVisibility } from '../shared/protocol/events';
import { isAccountId } from '../shared/protocol/friends';
import type { User } from '../shared/protocol/user';

/** Un rendez-vous tel qu'il est rangé, avec le nom de son créateur et de ses inscrits (ceux qui ont validé leur nom). */
export interface StoredEvent {
  id: string;
  creatorId: string;
  creatorName: string;
  workout: Workout;
  courseId: string;
  startAt: number;
  durationS: number;
  visibility: EventVisibility;
  ftpW: number;
  massKg: number;
  cancelled: boolean;
  riders: { id: string; name: string }[];
  /** Le créateur est quelqu'un que le lecteur a ajouté (rempli à la lecture, comme les trois suivants). */
  friend?: boolean;
  /** Le nom de qui a invité le lecteur, le premier. */
  invitedBy?: string;
  /** Les comptes que le lecteur a invités. */
  asked?: string[];
  /** Les amis du lecteur qui y sont inscrits. */
  going?: string[];
  /** Le lecteur a répondu « Non merci » : `invitedBy` n'est alors pas rempli. */
  declined?: boolean;
}

export type NewEvent = Omit<StoredEvent, 'creatorName' | 'cancelled' | 'riders' | 'friend' | 'invitedBy' | 'asked' | 'going' | 'declined'>;

export interface EventStore {
  /** Ce que `userId` voit, à venir ou en cours, le plus proche d'abord. */
  listFor(userId: string, now: number): Promise<StoredEvent[]>;
  /** Le rendez-vous `id`, même passé, s'il regarde `userId` ; `undefined` sinon. */
  find(id: string, userId: string): Promise<StoredEvent | undefined>;
  /** Rendez-vous non annulés de ce créateur qui n'ont pas commencé. */
  countUpcoming(creatorId: string, now: number): Promise<number>;
  /** Range le rendez-vous et inscrit son créateur. */
  create(e: NewEvent, now: number): Promise<void>;
  /** Inscrit `userId` s'il reste de la place (`max` inscrits) ; `false` sinon. Sans effet s'il l'est déjà. */
  join(id: string, userId: string, max: number, now: number): Promise<boolean>;
  /** Désinscrit `userId`, et oublie les invitations qu'il avait reçues ou envoyées pour ce rendez-vous. */
  leave(id: string, userId: string): Promise<void>;
  /** `userId` dit « Non merci » à ce rendez-vous ; un « J’y serai » ensuite l'efface. */
  decline(id: string, userId: string, now: number): Promise<void>;
  /** `friendId` est un ami que `userId` a ajouté, dont le nom est validé. */
  hasFriend(userId: string, friendId: string): Promise<boolean>;
  /** `inviterId` invite `userId` ; `false` s'il a déjà fait `max` invitations à ce rendez-vous. Sans effet s'il l'a déjà invité. */
  invite(id: string, userId: string, inviterId: string, max: number, now: number): Promise<boolean>;
  cancel(id: string, now: number): Promise<void>;
  /** Le créateur et ceux qu'il a ajoutés en amis : qui entre à un rendez-vous « amis ». */
  allowedFor(creatorId: string): Promise<string[]>;
}

interface Accounts {
  userOf(req: Request): Promise<User | undefined>;
  mutating(req: Request): boolean;
}

/** La page compte « Dans 5 min » avec son horloge : on tolère son écart et le temps de l'envoi. */
const SLACK_MS = 2 * 60_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const wire = (e: StoredEvent, userId: string): GroupEvent => ({
  id: e.id,
  name: e.creatorName,
  mine: e.creatorId === userId,
  workout: e.workout,
  courseId: e.courseId,
  startAt: e.startAt,
  durationS: e.durationS,
  visibility: e.visibility,
  cancelled: e.cancelled,
  joined: e.riders.some((r) => r.id === userId),
  riders: e.riders.map((r) => r.name),
  friend: e.friend ?? false,
  ...(e.invitedBy !== undefined && { invitedBy: e.invitedBy }),
  ...(e.declined && { declined: true }),
  asked: e.asked ?? [],
  going: e.going ?? [],
});

const inRange = (v: unknown, [min, max]: readonly [number, number]): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

function readNew(v: unknown, now: number): Omit<NewEvent, 'id' | 'creatorId'> | undefined {
  const x = v as Record<string, unknown>;
  const workout = readWireWorkout(x?.workout);
  // La lecture du réseau ne garde pas le sport : on le juge sur ce qui est arrivé.
  if (!workout || ((x.workout as { sport?: unknown }).sport ?? 'ride') !== 'ride') return undefined;
  const { courseId, startAt, visibility, ftpW, massKg } = x;
  if (typeof courseId !== 'string' || !/^[\w-]+$/.test(courseId) || courseId.length > MAX_COURSE_ID_CHARS) return undefined;
  if (typeof startAt !== 'number' || !(startAt >= now + MIN_AHEAD_MS - SLACK_MS && startAt <= now + MAX_AHEAD_MS)) return undefined;
  if (!isVisibility(visibility) || !inRange(ftpW, GROUP_FTP_RANGE_W) || !inRange(massKg, GROUP_MASS_RANGE_KG)) return undefined;
  return { workout, courseId, startAt: Math.round(startAt), durationS: totalDurationS(workout), visibility, ftpW, massKg };
}

export function createEvents(accounts: Accounts, store: EventStore, now: () => number = () => Date.now(), newId: () => string = () => crypto.randomUUID()) {
  /**
   * « Inviter » : ses amis seulement. Tout inscrit invite à un rendez-vous public ; à un rendez-vous « mes amis », seul son
   * créateur, pour que l'invité puisse le voir.
   */
  async function invite(user: User, asked: unknown): Promise<Response | undefined> {
    const { id, userId } = (asked ?? {}) as Record<string, unknown>;
    if (!isEventId(id) || !isAccountId(userId) || userId === user.id) return json({ error: 'invalid_request' }, 400);
    const t = now();
    const e = await store.find(id, user.id);
    if (!e) return json({ error: 'unknown_event' }, 404);
    if (e.cancelled) return json({ error: 'cancelled' }, 409);
    if (roomWindow(e, t) === 'over') return json({ error: 'over' }, 409);
    const joined = (who: string) => e.riders.some((r) => r.id === who);
    if (e.creatorId !== user.id && !(e.visibility === 'all' && joined(user.id))) return json({ error: 'not_allowed' }, 403);
    if (!(await store.hasFriend(user.id, userId))) return json({ error: 'not_friend' }, 409);
    if (joined(userId)) return undefined; // déjà de la partie : rien à ranger
    if (e.riders.length >= MAX_REGISTERED) return json({ error: 'full' }, 409);
    if (!(await store.invite(id, userId, user.id, MAX_INVITED, t))) return json({ error: 'invites_full' }, 409);
    return undefined;
  }

  async function act(user: User, body: Record<string, unknown>): Promise<Response | undefined> {
    const t = now();
    if (body.create !== undefined) {
      const fields = readNew(body.create, t);
      if (!fields) return json({ error: 'invalid_event' }, 400);
      if ((await store.countUpcoming(user.id, t)) >= MAX_UPCOMING) return json({ error: 'too_many' }, 409);
      await store.create({ ...fields, id: newId(), creatorId: user.id }, t);
      return undefined;
    }
    if (body.invite !== undefined) return invite(user, body.invite);
    const id = body.join ?? body.leave ?? body.cancel ?? body.decline;
    if (!isEventId(id)) return json({ error: 'invalid_request' }, 400);
    const e = await store.find(id, user.id);
    if (!e) return json({ error: 'unknown_event' }, 404);
    if (body.join !== undefined) {
      if (e.cancelled) return json({ error: 'cancelled' }, 409);
      if (roomWindow(e, t) === 'over') return json({ error: 'over' }, 409);
      if (!(await store.join(id, user.id, MAX_REGISTERED, t))) return json({ error: 'full' }, 409);
    } else if (body.decline !== undefined) {
      // Inscrit, on ne refuse pas : on se désinscrit.
      if (!e.riders.some((r) => r.id === user.id)) await store.decline(id, user.id, t);
    } else if (body.leave !== undefined) {
      if (e.creatorId === user.id) return json({ error: 'creator' }, 409);
      await store.leave(id, user.id);
    } else {
      // Annuler n'appartient qu'au créateur : aux autres, on ne dit pas plus qu'à propos d'un rendez-vous inconnu.
      if (e.creatorId !== user.id) return json({ error: 'unknown_event' }, 404);
      // Commencé, il ne s'annule plus : des inscrits roulent.
      if (t >= e.startAt) return json({ error: 'started' }, 409);
      await store.cancel(id, t);
    }
    return undefined;
  }

  return async function handle(req: Request): Promise<Response | undefined> {
    if (new URL(req.url).pathname !== EVENTS_PATH) return undefined;
    if (req.method !== 'GET' && req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (req.method === 'POST' && !accounts.mutating(req)) return json({ error: 'forbidden' }, 403);
    const user = await accounts.userOf(req);
    if (!user) return json({ error: 'not_signed_in' }, 401);
    if (!user.nameConfirmed) return json({ error: 'name_pending' }, 403);
    if (user.demo) return json({ error: 'demo_account' }, 403);

    if (req.method === 'POST') {
      const text = await req.text();
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(text.length > MAX_CREATE_CHARS ? '' : text) as Record<string, unknown>;
      } catch {
        return json({ error: 'invalid_json' }, 400);
      }
      const refused = await act(user, body ?? {});
      if (refused) return refused;
    }
    return json({ events: (await store.listFor(user.id, now())).map((e) => wire(e, user.id)) });
  };
}

/** Ce que la salle lit d'un rendez-vous pour ouvrir son groupe : la séance, l'heure et l'allure viennent de la base, jamais du client. */
export interface RoomEvent {
  id: string;
  /** Le nom du créateur. */
  name: string;
  creatorId: string;
  workout: Workout;
  courseId: string;
  t0: number;
  ftpW: number;
  massKg: number;
  /** Rendez-vous « amis » : les seuls comptes admis. Absent : tout le monde. */
  allowed?: string[];
}

export type RoomEventResult = { ok: true; event: RoomEvent } | { ok: false; reason: 'unknown' | 'cancelled' | 'early' | 'over' };

export type ReadRoomEvent = (eventId: string, userId: string) => Promise<RoomEventResult>;

export function createRoomEvents(store: EventStore, now: () => number = () => Date.now()): ReadRoomEvent {
  return async (eventId, userId) => {
    const t = now();
    const e = await store.find(eventId, userId);
    if (!e) return { ok: false, reason: 'unknown' };
    if (e.cancelled) return { ok: false, reason: 'cancelled' };
    const window = roomWindow(e, t);
    if (window !== 'open') return { ok: false, reason: window };
    const allowed = e.visibility === 'friends' ? await store.allowedFor(e.creatorId) : undefined;
    return {
      ok: true,
      event: { id: e.id, name: e.creatorName, creatorId: e.creatorId, workout: e.workout, courseId: e.courseId, t0: e.startAt, ftpW: e.ftpW, massKg: e.massKg, ...(allowed && { allowed }) },
    };
  };
}
