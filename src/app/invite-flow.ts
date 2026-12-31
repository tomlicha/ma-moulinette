import { invitable } from '../domain/group/calendar';
import type { EventChange, EventsFailure, NewEventFields } from '../infra/net/events';
import type { GroupEvent } from '../infra/net/events-protocol';
import { MAX_REGISTERED } from '../shared/protocol/events';

/** La personne qu'on invite. */
export interface Guest {
  uid: string;
  name: string;
}

/** `ask` : à inviter ; `asked` : c'est fait ; `going` : elle y sera déjà ; `full` : plus de place. */
export type InviteState = 'ask' | 'asked' | 'going' | 'full';

export interface InviteChoice {
  event: GroupEvent;
  state: InviteState;
}

export type InviteResult = { ok: true } | { ok: false; reason: EventsFailure };

/** Ce qu'il en est d'un ami pour une sortie. */
export function inviteState(e: GroupEvent, uid: string): InviteState {
  return e.going.includes(uid) ? 'going' : e.asked.includes(uid) ? 'asked' : e.riders.length >= MAX_REGISTERED ? 'full' : 'ask';
}

export interface InviteBook {
  readonly events: readonly GroupEvent[];
  change(change: EventChange): Promise<InviteResult>;
}

/** « Inviter », depuis la porte du garage : qui l'on invite, à quels rendez-vous, et l'envoi. */
export class InviteFlow {
  private who: Guest | undefined;

  constructor(private readonly book: InviteBook) {}

  get guest(): Guest | undefined {
    return this.who;
  }

  start(guest: Guest): void {
    this.who = guest;
  }

  stop(): void {
    this.who = undefined;
  }

  /** Les rendez-vous où je peux inviter, avec ce qu'il en est pour la personne choisie. */
  choices(now: number): InviteChoice[] {
    const guest = this.who;
    if (!guest) return [];
    return invitable(this.book.events, now).map((event) => ({ event, state: inviteState(event, guest.uid) }));
  }

  send(eventId: string): Promise<InviteResult> {
    return this.invite(eventId, this.who);
  }

  /** Invite une personne précise (la rangée d'amis du mur). */
  sendTo(eventId: string, guest: Guest): Promise<InviteResult> {
    return this.invite(eventId, guest);
  }

  /** Programme un rendez-vous, puis y invite la personne choisie ; refusée seule, l'invitation laisse le rendez-vous pris. */
  async create(fields: NewEventFields): Promise<{ ok: true; invited: InviteResult } | { ok: false; reason: EventsFailure }> {
    // La personne choisie au départ : le panneau peut se fermer pendant l'envoi.
    const guest = this.who;
    const before = new Set(this.book.events.map((e) => e.id));
    const created = await this.book.change({ create: fields });
    if (!created.ok) return created;
    if (!guest) return { ok: true, invited: { ok: true } };
    const fresh = this.book.events.find((e) => e.mine && !before.has(e.id));
    return { ok: true, invited: fresh ? await this.invite(fresh.id, guest) : { ok: false, reason: 'unknown_event' } };
  }

  private invite(id: string, guest: Guest | undefined): Promise<InviteResult> {
    return guest ? this.book.change({ invite: { id, userId: guest.uid } }) : Promise.resolve({ ok: true });
  }
}
