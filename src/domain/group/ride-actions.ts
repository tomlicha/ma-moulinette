import { roomWindow, type EventVisibility } from '../../shared/protocol/events';

/** Ce qu'on peut faire d'un rendez-vous : le calendrier et le mur des sorties s'accordent ici. Sans DOM. */

export interface RideLike {
  startAt: number;
  durationS: number;
  joined: boolean;
  mine: boolean;
  cancelled: boolean;
  visibility: EventVisibility;
  invitedBy?: string | undefined;
}

/** `enter` : rejoindre la salle ; `join` : « J'y serai » ; `leave` : « Je n'y serai plus » ; `cancel` : annuler le sien. */
export type EventAction = 'enter' | 'join' | 'leave' | 'cancel' | 'decline';

/** Ce qu'on peut faire d'un rendez-vous maintenant, le geste principal d'abord. */
export function eventActions(e: RideLike, now: number): EventAction[] {
  const window = roomWindow(e, now);
  if (e.cancelled || window === 'over') return [];
  const actions: EventAction[] = [];
  if (window === 'open') actions.push('enter');
  else if (!e.joined) actions.push('join');
  else if (!e.mine) actions.push('leave');
  if (e.mine && now < e.startAt) actions.push('cancel');
  if (!e.joined && e.invitedBy !== undefined) actions.push('decline');
  return actions;
}

/** `poster` : télécharger l'affiche de la mienne. */
export type RideGesture = EventAction | 'invite' | 'poster';

/** Les gestes de la barre du mur : `main`, le bouton orange, et les autres. */
export interface RideGestures {
  main?: RideGesture;
  others: RideGesture[];
}

export function rideGestures(e: RideLike, now: number): RideGestures {
  if (e.cancelled || roomWindow(e, now) === 'over') return { others: [] };
  const actions = eventActions(e, now);
  // Comme `invitable` (calendar.ts) : la mienne, ou une sortie ouverte à tous où je suis inscrit.
  const invite = e.mine || (e.joined && e.visibility === 'all');
  const main: RideGesture | undefined = actions[0] === 'enter' || actions[0] === 'join' ? actions[0] : e.mine ? 'poster' : undefined;
  const others: RideGesture[] = actions.filter((a) => a !== main);
  if (invite) others.unshift('invite');
  if (e.mine && main !== 'poster') others.push('poster');
  return main ? { main, others } : { others };
}
