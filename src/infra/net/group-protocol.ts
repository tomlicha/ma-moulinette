/**
 * Messages JSON de « rouler avec d'autres » (docs/design/groupe.md, section 5), en plus de `welcome`, `join` et `leave` de
 * la salle. Rares, donc en texte ; les positions restent en binaire (`protocol.ts`).
 *
 * Client → serveur :
 *   { type: 'joinable', who }       qui peut me rejoindre : 'none' | 'friends' | 'all' (envoyé à la connexion et à chaque changement)
 *   { type: 'follow', slot }        rejoindre et suivre le coureur `slot`
 *   { type: 'unfollow' }            arrêter de suivre
 *   { type: 'refuse', slot }        le coureur suivi ne veut plus de ce suiveur
 *   { type: 'who', q? }             qui est en ligne (filtré par nom) et quels groupes existent
 *   { type: 'figure', figure }    le personnage porté, 'm' ou 'f' (envoyé à la connexion s'il est 'f', et à chaque changement)
 *   { type: 'look', sport, outfit, activity }  mon allure : sport, pièces portées, activité (voir `wardrobe/look.ts`)
 *   { type: 'jerseysChanged' }      un temps vient d'être envoyé (ou la page vient de se charger) : redire les maillots, puis les relire
 *   { type: 'friends', ids }        mes amis (identifiants de compte) : la salle s'en sert pour les montrer en tête et pour « mes amis peuvent me rejoindre »
 *   { type: 'time', c }             heure du client, pour régler l'horloge commune
 *   { type: 'groupCreate', workout, courseId, startInS, ftpW, massKg }   crée une séance de groupe qui démarre dans `startInS`
 *                                       secondes ; sa FTP et sa masse fixent l'allure du groupe (voir `domain/group/group-pace.ts`)
 *   { type: 'groupJoin', id } · { type: 'groupLeave' }
 *   { type: 'groupResume', id }          reprendre sa place dans le groupe `id` après une coupure (même compte, nouveau numéro) : la salle
 *                                       renvoie `groupState`, ou `groupClosed` « unknown » si la place a été rendue
 *   { type: 'groupRoute', leg, index }   le créateur du groupe choisit la route `index` au carrefour qui précède la route `leg` du trajet
 *   { type: 'groupStartNow' }            le créateur du groupe ramène le départ à dans 10 secondes
 *   { type: 'groupZone', zone }          ma place dans le peloton selon mon effort (devant, dedans, derrière) a changé
 *   { type: 'groupDistance', distanceM, pedalling }   en balade : ma distance depuis le départ (une fois par seconde)
 *   { type: 'groupOpen', eventId }       ouvre (ou rejoint) la salle d'attente d'un rendez-vous ; la salle le lit en base
 *   { type: 'eventCancelled', eventId }  le rendez-vous vient d'être annulé : la salle le vérifie en base et ferme son groupe
 *
 * Serveur → client :
 *   { type: 'followStart', slot, name, pos }   accepté : où se trouve le coureur suivi, pour se placer derrière lui
 *   { type: 'followEnd', reason }              le suivi est fini (refusé, impossible, ou le coureur est parti)
 *   { type: 'followedBy', slot, name }         quelqu'un me suit
 *   { type: 'unfollowedBy', slot }             il ne me suit plus
 *   { type: 'who', riders, groups, total }     réponse à `who` ; chaque coureur : `uid` (son compte), `friend` (je l'ai ajouté), `open` (je peux le rejoindre)
 *   { type: 'time', c, s }                     l'heure du client renvoyée, et celle du serveur (horloge commune)
 *   { type: 'groupState', group }              on est dans ce groupe : séance, parcours, départ, membres
 *   { type: 'groupMembers', id, leader, members }   les membres ont changé (et peut-être le créateur : le plus ancien qui reste)
 *   { type: 'groupZone', slot, zone }           la place d'un membre dans le peloton (à tout le groupe, lui compris)
 *   { type: 'groupDistance', slot, distanceM, pedalling }   la distance d'un autre membre d'une balade
 *   { type: 'groupRoute', leg, index }          le choix du créateur, à appliquer par tous quand leur trajet valide cette route
 *   { type: 'groupClosed', id, reason }        le groupe n'existe plus pour nous (refusé, plein, fini, vide)
 *   { type: 'groupTime', id, t0 }              le départ de notre groupe a changé
 *   { type: 'groupInvite', id, name, workoutName, t0, freeRide? }   un coureur que j'ai ajouté en ami (`name`) ouvre une séance
 */
import type { PackZone } from '../../domain/group/effort-zone';
import type { NetPosition } from '../../domain/course/track';
import type { Workout } from '../../domain/workout/model';
import { isAccountId, MAX_FRIENDS } from '../../shared/protocol/friends';
import { readWireWorkout } from '../../domain/workout/wire';
import { isFigure, type Figure } from '../../shared/figure';
import { isEventId } from '../../shared/protocol/events';
import { ACTIVITIES, checkLook, type Activity, type Look } from '../../domain/progress/wardrobe/look';

export type JoinableBy = 'none' | 'friends' | 'all';
export const JOINABLE_VALUES: readonly JoinableBy[] = ['none', 'friends', 'all'];

export type FollowEndReason =
  | 'unavailable' // le coureur n'existe pas, ne roule pas, ou c'est soi-même
  | 'denied' // son réglage « Qui peut me rejoindre » refuse
  | 'refused' // il a retiré son accord
  | 'left'; // il est parti

/** Un coureur en ligne, tel que la liste « En ligne » le montre. */
export interface OnlineRider {
  slot: number;
  name: string;
  /** Il est en sortie en ce moment : on peut le rejoindre. */
  riding: boolean;
  /** L'identifiant de son compte : de quoi l'ajouter en ami. */
  uid: string;
  /** Je l'ai ajouté en ami. */
  friend: boolean;
  /** Son réglage « Qui peut me rejoindre » me laisse le rejoindre (tout le monde, ou ses amis dont je suis). */
  open: boolean;
  /** Ce qu'il fait ; absent tant qu'il ne l'a pas dit. */
  activity?: Activity;
}

export interface GroupMember {
  slot: number;
  name: string;
  /** L'identifiant de son compte (absent s'il a quitté la salle) : de quoi savoir avec qui on a roulé. */
  uid?: string;
  /** Sa place dans le peloton selon son effort ; absente : dedans. */
  zone?: PackZone;
}

/** Ce qu'on sait d'un groupe sans le rejoindre. */
export interface GroupSummary {
  id: string;
  name: string;
  /** Qui l'a ouvert : chacun nomme alors le groupe dans sa langue (domain/group/group-title.ts). */
  by?: string;
  workoutName: string;
  courseId: string;
  /** Départ, en ms sur l'horloge du serveur. */
  t0: number;
  durationS: number;
  count: number;
  /** Une balade et non une séance (domain/group/balade.ts). */
  freeRide?: true;
}

/** Un groupe qu'on a rejoint : tout ce qu'il faut pour rouler la même séance au même endroit au même instant. */
export interface GroupState {
  id: string;
  name: string;
  /** Qui l'a ouvert (voir `GroupSummary.by`). */
  by?: string;
  workout: Workout;
  courseId: string;
  t0: number;
  members: GroupMember[];
  /** FTP et masse du créateur à la création : le coureur de référence dont le groupe prend l'allure (fixe, même s'il part). */
  ftpW: number;
  massKg: number;
  /** Numéro du créateur du groupe (le plus ancien membre s'il est parti) : c'est lui qui choisit la route aux carrefours. */
  leader: number;
  /** Les choix déjà faits, `[route, option]` : de quoi rejouer le trajet quand on arrive en retard. */
  routes: [number, number][];
  /** Le groupe d'un rendez-vous du calendrier : départ à l'heure annoncée, sans « Partir maintenant ». */
  eventId?: string;
}

/** `early`, `cancelled` : la salle d'un rendez-vous pas encore ouverte, ou le rendez-vous annulé. */
const CLOSED_REASONS = ['unknown', 'full', 'invalid', 'over', 'empty', 'early', 'cancelled'] as const;
export type GroupClosedReason = (typeof CLOSED_REASONS)[number];

const PACK_ZONES: readonly PackZone[] = ['front', 'pack', 'back'];
const isZone = (v: unknown): v is PackZone => PACK_ZONES.includes(v as PackZone);

export type ClientGroupMessage =
  | { type: 'joinable'; who: JoinableBy }
  | { type: 'follow'; slot: number }
  | { type: 'unfollow' }
  | { type: 'refuse'; slot: number }
  | { type: 'who'; q: string }
  | { type: 'friends'; ids: string[] }
  | { type: 'figure'; figure: Figure }
  | ({ type: 'look' } & Look)
  | { type: 'time'; c: number }
  | { type: 'groupCreate'; workout: Workout; courseId: string; startInS: number; ftpW: number; massKg: number }
  | { type: 'groupJoin'; id: string }
  | { type: 'groupLeave' }
  | { type: 'groupResume'; id: string }
  | { type: 'groupRoute'; leg: number; index: number }
  | { type: 'groupStartNow' }
  | { type: 'groupZone'; zone: PackZone }
  | { type: 'groupDistance'; distanceM: number; pedalling: boolean }
  | { type: 'groupOpen'; eventId: string }
  | { type: 'eventCancelled'; eventId: string }
  | { type: 'jerseysChanged' };

export type ServerGroupMessage =
  | { type: 'followStart'; slot: number; name: string; pos: NetPosition }
  | { type: 'followEnd'; reason: FollowEndReason }
  | { type: 'followedBy'; slot: number; name: string }
  | { type: 'unfollowedBy'; slot: number }
  | { type: 'who'; riders: OnlineRider[]; groups: GroupSummary[]; total: number }
  | { type: 'time'; c: number; s: number }
  | { type: 'groupState'; group: GroupState }
  | { type: 'groupMembers'; id: string; leader: number; members: GroupMember[] }
  | { type: 'groupRoute'; leg: number; index: number }
  | { type: 'groupZone'; slot: number; zone: PackZone }
  | { type: 'groupDistance'; slot: number; distanceM: number; pedalling: boolean }
  | { type: 'groupClosed'; id: string; reason: GroupClosedReason }
  | { type: 'groupTime'; id: string; t0: number }
  | { type: 'groupInvite'; id: string; name: string; workoutName: string; t0: number; freeRide?: true };

/** Taille maximale d'un petit ordre du client : tout le reste est rejeté. */
const MAX_TEXT_CHARS = 256;
/** Taille maximale d'une allure : seize emplacements aux noms les plus longs. */
const MAX_LOOK_CHARS = 1500;
/** Taille maximale de la liste d'amis envoyée à la salle : `MAX_FRIENDS` identifiants de 40 caractères au plus. */
const MAX_FRIENDS_CHARS = 5000;
/** Taille maximale de la création d'un groupe, qui porte une séance entière. */
export const MAX_CREATE_CHARS = 40_000;
export const MAX_QUERY_CHARS = 40;
export const MAX_ID_CHARS = 24;
export const MAX_COURSE_ID_CHARS = 40;
/** Rang de route et numéro d'option acceptés : un trajet de séance ne dépasse pas quelques centaines de routes, un carrefour a moins de dix options. */
export const MAX_ROUTE_LEG = 10_000;
export const MAX_ROUTE_INDEX = 9;
/** Bornes de la FTP et de la masse (coureur et vélo) d'un créateur de groupe, en W et en kg : au-delà, c'est une erreur ou une triche. */
export const GROUP_FTP_RANGE_W = [50, 700] as const;
export const GROUP_MASS_RANGE_KG = [30, 250] as const;
const inRange = (v: unknown, [min, max]: readonly [number, number]): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/** Distance parcourue depuis le départ acceptée, en m : bien plus que la plus longue balade. */
export const MAX_RIDE_DISTANCE_M = 1_000_000;
const isDistance = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= MAX_RIDE_DISTANCE_M;

const isSlot = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffff;
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isId = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && /^[\w-]+$/.test(v);

/** Lit un message du client ; `undefined` s'il est mal formé, trop long ou inconnu. */
export function parseClientMessage(text: string): ClientGroupMessage | undefined {
  if (text.length > MAX_CREATE_CHARS) return undefined;
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return undefined;
  const max = m.type === 'friends' ? MAX_FRIENDS_CHARS : m.type === 'look' ? MAX_LOOK_CHARS : m.type === 'groupCreate' ? MAX_CREATE_CHARS : MAX_TEXT_CHARS;
  if (text.length > max) return undefined;
  switch (m.type) {
    case 'joinable':
      return JOINABLE_VALUES.includes(m.who as JoinableBy) ? { type: 'joinable', who: m.who as JoinableBy } : undefined;
    case 'follow':
      return isSlot(m.slot) ? { type: 'follow', slot: m.slot } : undefined;
    case 'refuse':
      return isSlot(m.slot) ? { type: 'refuse', slot: m.slot } : undefined;
    case 'jerseysChanged':
      return { type: 'jerseysChanged' };
    case 'unfollow':
      return { type: 'unfollow' };
    case 'who': {
      const q = m.q === undefined ? '' : m.q;
      return typeof q === 'string' && q.length <= MAX_QUERY_CHARS ? { type: 'who', q } : undefined;
    }
    case 'time':
      return isFiniteNumber(m.c) ? { type: 'time', c: m.c } : undefined;
    case 'figure':
      return isFigure(m.figure) ? { type: 'figure', figure: m.figure } : undefined;
    case 'look': {
      const look = checkLook(m);
      return look && { type: 'look', ...look };
    }
    case 'friends': {
      if (!Array.isArray(m.ids) || m.ids.length > MAX_FRIENDS || !m.ids.every(isAccountId)) return undefined;
      return { type: 'friends', ids: [...new Set(m.ids as string[])] };
    }
    case 'groupCreate': {
      const workout = readWireWorkout(m.workout);
      if (!workout || !isId(m.courseId, MAX_COURSE_ID_CHARS) || !isFiniteNumber(m.startInS)) return undefined;
      if (!inRange(m.ftpW, GROUP_FTP_RANGE_W) || !inRange(m.massKg, GROUP_MASS_RANGE_KG)) return undefined;
      return { type: 'groupCreate', workout, courseId: m.courseId, startInS: m.startInS, ftpW: m.ftpW, massKg: m.massKg };
    }
    case 'groupJoin':
      return isId(m.id, MAX_ID_CHARS) ? { type: 'groupJoin', id: m.id } : undefined;
    case 'groupLeave':
      return { type: 'groupLeave' };
    case 'groupStartNow':
      return { type: 'groupStartNow' };
    case 'groupZone':
      return isZone(m.zone) ? { type: 'groupZone', zone: m.zone } : undefined;
    case 'groupDistance':
      return isDistance(m.distanceM) && typeof m.pedalling === 'boolean' ? { type: 'groupDistance', distanceM: m.distanceM, pedalling: m.pedalling } : undefined;
    case 'groupOpen':
    case 'eventCancelled':
      return isEventId(m.eventId) ? { type: m.type, eventId: m.eventId } : undefined;
    case 'groupResume':
      return isId(m.id, MAX_ID_CHARS) ? { type: 'groupResume', id: m.id } : undefined;
    case 'groupRoute':
      return isRoute(m.leg, m.index) ? { type: 'groupRoute', leg: m.leg as number, index: m.index as number } : undefined;
    default:
      return undefined;
  }
}

const isRoute = (leg: unknown, index: unknown): boolean =>
  typeof leg === 'number' && Number.isInteger(leg) && leg >= 0 && leg <= MAX_ROUTE_LEG && typeof index === 'number' && Number.isInteger(index) && index >= 0 && index <= MAX_ROUTE_INDEX;

const readRoutes = (v: unknown): [number, number][] | undefined => {
  if (!Array.isArray(v) || v.length > MAX_ROUTE_LEG) return undefined;
  const out: [number, number][] = [];
  for (const r of v as unknown[]) {
    if (!Array.isArray(r) || r.length !== 2 || !isRoute(r[0], r[1])) return undefined;
    out.push([r[0] as number, r[1] as number]);
  }
  return out;
};

const readMembers = (v: unknown): GroupMember[] | undefined => {
  if (!Array.isArray(v) || v.length > 255) return undefined;
  const out: GroupMember[] = [];
  for (const x of v as Record<string, unknown>[]) {
    if (!x || !isSlot(x.slot) || typeof x.name !== 'string') return undefined;
    out.push({ slot: x.slot, name: x.name, ...(isId(x.uid, 64) ? { uid: x.uid } : {}), ...(isZone(x.zone) && { zone: x.zone }) });
  }
  return out;
};

const readSummary = (x: Record<string, unknown>): GroupSummary | undefined =>
  isId(x.id, MAX_ID_CHARS) &&
  typeof x.name === 'string' &&
  typeof x.workoutName === 'string' &&
  typeof x.courseId === 'string' &&
  isFiniteNumber(x.t0) &&
  isFiniteNumber(x.durationS) &&
  isFiniteNumber(x.count)
    ? { id: x.id, name: x.name, ...(typeof x.by === 'string' && { by: x.by }), workoutName: x.workoutName, courseId: x.courseId, t0: x.t0, durationS: x.durationS, count: x.count, ...(x.freeRide === true && { freeRide: true as const }) }
    : undefined;

/** Lit un message du serveur sur le suivi ou les groupes ; `undefined` pour tout autre message. */
export function parseServerMessage(m: Record<string, unknown>): ServerGroupMessage | undefined {
  switch (m.type) {
    case 'followStart': {
      const pos = m.pos as Partial<NetPosition> | undefined;
      if (!isSlot(m.slot) || typeof m.name !== 'string' || !pos || typeof pos.edgeId !== 'string') return undefined;
      if (typeof pos.forward !== 'boolean' || typeof pos.s !== 'number' || !Number.isFinite(pos.s)) return undefined;
      return { type: 'followStart', slot: m.slot, name: m.name, pos: { edgeId: pos.edgeId, forward: pos.forward, s: pos.s } };
    }
    case 'followEnd':
      return m.reason === 'unavailable' || m.reason === 'denied' || m.reason === 'refused' || m.reason === 'left'
        ? { type: 'followEnd', reason: m.reason }
        : undefined;
    case 'followedBy':
      return isSlot(m.slot) && typeof m.name === 'string' ? { type: 'followedBy', slot: m.slot, name: m.name } : undefined;
    case 'unfollowedBy':
      return isSlot(m.slot) ? { type: 'unfollowedBy', slot: m.slot } : undefined;
    case 'who': {
      if (!Array.isArray(m.riders) || !Array.isArray(m.groups) || !isFiniteNumber(m.total)) return undefined;
      const riders: OnlineRider[] = [];
      for (const r of m.riders as Record<string, unknown>[]) {
        if (!r || !isSlot(r.slot) || typeof r.name !== 'string' || typeof r.riding !== 'boolean') return undefined;
        if (!isAccountId(r.uid) || typeof r.friend !== 'boolean' || typeof r.open !== 'boolean') return undefined;
        const activity = ACTIVITIES.find((a) => a === r.activity);
        riders.push({ slot: r.slot, name: r.name, riding: r.riding, uid: r.uid, friend: r.friend, open: r.open, ...(activity && { activity }) });
      }
      const groups: GroupSummary[] = [];
      for (const g of m.groups as Record<string, unknown>[]) {
        const s = g && readSummary(g);
        if (!s) return undefined;
        groups.push(s);
      }
      return { type: 'who', riders, groups, total: m.total };
    }
    case 'time':
      return isFiniteNumber(m.c) && isFiniteNumber(m.s) ? { type: 'time', c: m.c, s: m.s } : undefined;
    case 'groupState': {
      const g = m.group as Record<string, unknown> | undefined;
      if (!g || !isId(g.id, MAX_ID_CHARS) || typeof g.name !== 'string' || !isId(g.courseId, MAX_COURSE_ID_CHARS) || !isFiniteNumber(g.t0)) return undefined;
      const workout = readWireWorkout(g.workout);
      const members = readMembers(g.members);
      const routes = readRoutes(g.routes);
      if (!workout || !members || !routes || !isSlot(g.leader)) return undefined;
      if (!inRange(g.ftpW, GROUP_FTP_RANGE_W) || !inRange(g.massKg, GROUP_MASS_RANGE_KG)) return undefined;
      return { type: 'groupState', group: { id: g.id, name: g.name, ...(typeof g.by === 'string' && { by: g.by }), workout, courseId: g.courseId, t0: g.t0, members, ftpW: g.ftpW, massKg: g.massKg, leader: g.leader, routes, ...(isEventId(g.eventId) && { eventId: g.eventId }) } };
    }
    case 'groupMembers': {
      const members = readMembers(m.members);
      return isId(m.id, MAX_ID_CHARS) && members && isSlot(m.leader) ? { type: 'groupMembers', id: m.id, leader: m.leader, members } : undefined;
    }
    case 'groupRoute':
      return isRoute(m.leg, m.index) ? { type: 'groupRoute', leg: m.leg as number, index: m.index as number } : undefined;
    case 'groupZone':
      return isSlot(m.slot) && isZone(m.zone) ? { type: 'groupZone', slot: m.slot, zone: m.zone } : undefined;
    case 'groupDistance':
      return isSlot(m.slot) && isDistance(m.distanceM) && typeof m.pedalling === 'boolean' ? { type: 'groupDistance', slot: m.slot, distanceM: m.distanceM, pedalling: m.pedalling } : undefined;
    case 'groupTime':
      return isId(m.id, MAX_ID_CHARS) && isFiniteNumber(m.t0) ? { type: 'groupTime', id: m.id, t0: m.t0 } : undefined;
    case 'groupInvite':
      return isId(m.id, MAX_ID_CHARS) && typeof m.name === 'string' && typeof m.workoutName === 'string' && isFiniteNumber(m.t0)
        ? { type: 'groupInvite', id: m.id, name: m.name, workoutName: m.workoutName, t0: m.t0, ...(m.freeRide === true && { freeRide: true as const }) }
        : undefined;
    case 'groupClosed':
      return isId(m.id, MAX_ID_CHARS) && CLOSED_REASONS.includes(m.reason as GroupClosedReason)
        ? { type: 'groupClosed', id: m.id, reason: m.reason as GroupClosedReason }
        : undefined;
    default:
      return undefined;
  }
}
