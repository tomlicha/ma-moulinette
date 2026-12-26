/**
 * Les rendez-vous de groupe (`/api/events`, docs/superpowers/specs/2026-12-23-calendrier-design.md) : ce que la page et le
 * serveur se disent de leurs limites et de la fenêtre où leur salle est ouverte.
 */
export const EVENTS_PATH = '/api/events';

/** Un rendez-vous se programme au plus tôt cela d'avance (plus près, on crée le groupe tout de suite), en ms. */
export const MIN_AHEAD_MS = 30 * 60_000;
/** … et au plus tard cela d'avance, en ms. */
export const MAX_AHEAD_MS = 60 * 24 * 3600_000;
/** La salle d'attente d'un rendez-vous ouvre ce temps avant le départ, en ms. */
export const OPEN_BEFORE_MS = 10 * 60_000;
/** Rendez-vous à venir au plus par coureur. */
export const MAX_UPCOMING = 10;
/** Inscrits au plus, la taille d'un groupe. */
export const MAX_REGISTERED = 30;
/** Invitations au plus d'un même coureur à un même rendez-vous. */
export const MAX_INVITED = 30;

export type EventVisibility = 'all' | 'friends';
export const isVisibility = (v: unknown): v is EventVisibility => v === 'all' || v === 'friends';

export const isEventId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);

/** La salle d'un rendez-vous : pas encore ouverte, ouverte (10 min avant et tant que la séance dure), ou finie. */
export function roomWindow(e: { startAt: number; durationS: number }, now: number): 'early' | 'open' | 'over' {
  if (now < e.startAt - OPEN_BEFORE_MS) return 'early';
  return now <= e.startAt + e.durationS * 1000 ? 'open' : 'over';
}
