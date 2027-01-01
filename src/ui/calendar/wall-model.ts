import { tr, trn } from '../../shared/i18n/tr';
import type { EventsStatus } from '../../app/events-book';
import type { InviteState } from '../../app/invite-flow';
import type { Visitor } from '../../domain/garage/visitors';
import { rideGestures, type RideGesture } from '../../domain/group/ride-actions';
import type { GroupEvent } from '../../infra/net/events-protocol';
import { roomWindow } from '../../shared/protocol/events';
import { countdownText, durationText } from '../online/online-model';
import { failureText, initials, riderInitials, ridersText, shortDay, timeText } from './calendar-model';
import { INVITE_WORD } from './plan-model';

/** Les mots du mur des sorties : la barre du bas et les affiches. Sans DOM. */

export type BarAct = RideGesture | 'plug' | 'ics' | 'join-friend' | 'invite-friend' | 'propose' | 'back' | 'send-invite';

export interface BarButton {
  act: BarAct;
  label: string;
  /** Sous le mot : « départ dans 5:42 ». */
  detail?: string | undefined;
  /** Le bouton orange. */
  main: boolean;
  /** Il dit où l'on en est, sans répondre. */
  disabled?: boolean;
  /** Un dessin à la place du mot, qui reste son nom accessible. */
  icon?: boolean;
}

export interface BarContent {
  title: string;
  sub?: string | undefined;
  riders: string[];
  buttons: BarButton[];
  note?: string | undefined;
}

/** Pourquoi on ne peut pas entrer ; `plug` : il manque le trainer. */
export interface Block {
  text: string;
  plug: boolean;
}

const LABEL: Record<RideGesture, string> = { enter: tr('Entrer'), join: tr('J’y serai'), leave: tr('Je n’y serai plus'), cancel: tr('Annuler la sortie'), decline: tr('Non merci'), invite: tr('Inviter'), poster: tr('Télécharger l’affiche') };

export function rideBar(e: GroupEvent, ctx: { now: number; courseName: string; block?: Block | undefined; confirming: boolean }): BarContent {
  const content: BarContent = {
    title: e.workout.name,
    // L'organisateur en tête : sur téléphone, la ligne se coupe par la fin.
    sub: [tr('Par {name}', { name: e.mine ? tr('toi') : e.name }), ctx.courseName, durationText(e.durationS), ridersText(e.riders)].join(' · '),
    riders: riderInitials(e.riders),
    buttons: [],
  };
  if (e.cancelled) return { ...content, note: failureText('cancelled') };
  const { main, others } = rideGestures(e, ctx.now);
  const button = (act: RideGesture, first: boolean): BarButton => {
    const detail = act === 'enter' ? (ctx.now < e.startAt ? tr('départ dans {now}', { now: countdownText(e.startAt - ctx.now) }) : tr('en cours')) : undefined;
    const label = act === 'cancel' && ctx.confirming ? tr('Confirmer l’annulation') : LABEL[act];
    // Quand un autre geste prend le bouton orange, l'affiche se réduit à son dessin : la barre du téléphone est courte.
    return { act, label, ...(detail !== undefined && { detail }), main: first, ...(act === 'poster' && !first && { icon: true }) };
  };
  const blocked = main === 'enter' ? ctx.block : undefined;
  if (blocked) content.note = blocked.text;
  if (blocked?.plug) content.buttons.push({ act: 'plug', label: tr('Brancher'), main: true });
  else if (main && !blocked) content.buttons.push(button(main, true));
  content.buttons.push(...others.map((a) => button(a, false)), { act: 'ics', label: tr('Ajouter à mon agenda'), main: false });
  return content;
}

export function friendBar(v: Visitor, canInvite: boolean): BarContent {
  const buttons: BarButton[] = v.riding
    ? [{ act: 'join-friend', label: tr('Rejoindre'), main: true }]
    : v.uid !== undefined && canInvite
      ? [{ act: 'invite-friend', label: tr('Inviter'), main: true }]
      : [];
  return { title: v.name, sub: v.riding ? tr('en sortie') : tr('en ligne'), riders: [initials(v.name)], buttons };
}

/** On invite un ami vu à la porte : la sortie choisie, et ce qu'on peut y faire pour lui (`state` absent : on ne peut pas). */
export function guestBar(guest: string, e: GroupEvent | undefined, state: InviteState | undefined, ctx: { now: number; sending: boolean }): BarContent {
  const back: BarButton = { act: 'back', label: tr('Retour'), main: false };
  const title = tr('Inviter {guest}', { guest });
  const propose: BarButton = { act: 'propose', label: tr('Proposer une sortie'), main: true };
  if (!e) return { title, sub: tr('Aucune sortie prévue'), riders: [], buttons: [back, propose] };
  const content: BarContent = { title, sub: `${e.workout.name} · ${shortDay(e.startAt, ctx.now)} · ${timeText(e.startAt)}`, riders: riderInitials(e.riders), buttons: [back] };
  if (!state) return { ...content, note: failureText('not_allowed'), buttons: [back, propose] };
  const now = ctx.sending ? 'sending' : state;
  content.buttons.push({ act: 'send-invite', label: INVITE_WORD[now], main: true, ...(now !== 'ask' && { disabled: true }) });
  return content;
}

/** La barre sans sortie choisie : pourquoi il n'y en a pas, ou de quoi en proposer une. */
export function emptyBar(status: EventsStatus, canPlan: boolean): BarContent {
  const only = (title: string): BarContent => ({ title, riders: [], buttons: [] });
  if (status === 'signed-out' || status === 'name') return only(failureText(status));
  if (status === 'unknown') return only(tr('On cherche les sorties…'));
  if (status === 'unavailable' && !canPlan) return only(tr('Impossible de joindre le serveur.'));
  return { ...only(tr('Aucune sortie prévue')), buttons: [{ act: 'propose', label: tr('Proposer une sortie'), main: true }] };
}

/** La pastille d'une affiche : le départ proche, l'invitation, ou la mienne. */
function badge(e: GroupEvent, now: number): string | undefined {
  if (e.cancelled) return undefined;
  if (roomWindow(e, now) === 'open') return now < e.startAt ? tr('Départ {now}', { now: countdownText(e.startAt - now) }) : tr('En cours');
  if (e.invitedBy !== undefined && !e.joined && !e.declined) return tr('{invitedBy} t’invite', { invitedBy: e.invitedBy });
  return e.mine ? tr('Ta sortie') : undefined;
}

/**
 * Les quatre places du mur : les trois sorties de la page, puis `extra` (« Proposer », ou l'affiche qui se dessine). Sans
 * sortie, il prend la première place : la quatrième sort de l'écran au repos sur téléphone.
 */
export function wallSlots<R, X>(rides: readonly R[], extra: X): (R | X | undefined)[] {
  return rides.length ? [rides[0], rides[1], rides[2], extra] : [extra];
}

export function posterTexts(e: GroupEvent, now: number): { title: string; when: string; badge?: string | undefined; cancelled: boolean } {
  return { title: e.workout.name, when: `${shortDay(e.startAt, now)} · ${timeText(e.startAt)}`, badge: badge(e, now), cancelled: e.cancelled };
}

/** Le nom accessible d'une affiche. */
export function posterLabel(e: GroupEvent, now: number): string {
  const said = e.cancelled ? tr('annulée') : badge(e, now);
  return [e.workout.name, `${shortDay(e.startAt, now)} ${timeText(e.startAt)}`, ...(said === undefined ? [] : [said])].join(', ');
}

export function wallSubtitle(connected: boolean, online: number): string {
  if (!connected) return '';
  if (online === 0) return tr('aucun ami en ligne');
  return trn(online, '{n} ami en ligne', '{n} amis en ligne');
}
