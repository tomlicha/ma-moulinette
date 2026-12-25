/**
 * Les rendez-vous de groupe, vus de la page (`/api/events`, src/server/events.ts). Sans Worker (build statique, serveur de dev
 * seul), tout répond « indisponible » : le calendrier montre mes séances seules, sans erreur.
 */
import type { Workout } from '../../domain/workout/model';
import { readWireWorkout } from '../../domain/workout/wire';
import { CSRF_HEADER } from '../../shared/protocol/csrf';
import { EVENTS_PATH, isEventId, isVisibility, type EventVisibility } from '../../shared/protocol/events';
import type { GroupEvent } from './events-protocol';

type Fetch = typeof fetch;

export interface NewEventFields {
  workout: Workout;
  courseId: string;
  startAt: number;
  visibility: EventVisibility;
  ftpW: number;
  massKg: number;
}

export type EventChange = { create: NewEventFields } | { join: string } | { leave: string } | { cancel: string } | { decline: string } | { invite: { id: string; userId: string } };

export type EventsFailure = 'signed-out' | 'name' | 'too_many' | 'full' | 'cancelled' | 'over' | 'started' | 'creator' | 'unknown_event' | 'invalid_event' | 'not_allowed' | 'not_friend' | 'invites_full' | 'unavailable';

export type EventsResult = { ok: true; events: GroupEvent[] } | { ok: false; reason: EventsFailure };

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

const REFUSALS: readonly EventsFailure[] = ['too_many', 'full', 'cancelled', 'over', 'started', 'creator', 'unknown_event', 'invalid_event', 'not_allowed', 'not_friend', 'invites_full'];

function readEvent(v: unknown): GroupEvent | undefined {
  const e = v as Record<string, unknown>;
  const workout = readWireWorkout(e?.workout);
  if (!workout || !isEventId(e.id) || typeof e.name !== 'string' || typeof e.courseId !== 'string' || !isVisibility(e.visibility)) return undefined;
  if (typeof e.startAt !== 'number' || typeof e.durationS !== 'number' || !Array.isArray(e.riders)) return undefined;
  return {
    id: e.id,
    name: e.name,
    mine: e.mine === true,
    workout,
    courseId: e.courseId,
    startAt: e.startAt,
    durationS: e.durationS,
    visibility: e.visibility,
    cancelled: e.cancelled === true,
    joined: e.joined === true,
    riders: strings(e.riders),
    friend: e.friend === true,
    ...(typeof e.invitedBy === 'string' && { invitedBy: e.invitedBy }),
    ...(e.declined === true && { declined: true }),
    asked: strings(e.asked),
    going: strings(e.going),
  };
}

async function answer(res: Response): Promise<EventsResult> {
  const body = (await res.json().catch(() => undefined)) as { events?: unknown; error?: string } | undefined;
  if (res.ok && Array.isArray(body?.events)) return { ok: true, events: body.events.map(readEvent).filter((e) => e !== undefined) };
  if (res.status === 401) return { ok: false, reason: 'signed-out' };
  if (body?.error === 'name_pending') return { ok: false, reason: 'name' };
  return { ok: false, reason: REFUSALS.find((r) => r === body?.error) ?? 'unavailable' };
}

async function call(f: Fetch, init: RequestInit): Promise<EventsResult> {
  try {
    return await answer(await f(EVENTS_PATH, { credentials: 'same-origin', ...init }));
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** Les rendez-vous que je vois. */
export const fetchEvents = (f: Fetch = fetch): Promise<EventsResult> => call(f, {});

/** Programmer, s'inscrire, se désinscrire, annuler ou inviter ; rend la liste à jour. */
export const changeEvents = (change: EventChange, f: Fetch = fetch): Promise<EventsResult> =>
  call(f, { method: 'POST', headers: { 'content-type': 'application/json', [CSRF_HEADER]: '1' }, body: JSON.stringify(change) });
