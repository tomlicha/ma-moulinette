import { invitable } from '../domain/group/calendar';
import type { EventsFailure } from '../infra/net/events';
import type { GroupEvent } from '../infra/net/events-protocol';
import type { FriendsResult } from '../infra/net/friends';
import type { Friend } from '../shared/protocol/friends';
import { inviteState, type Guest, type InviteFlow, type InviteState } from './invite-flow';

export type WallInviteState =
  | { mode: 'closed' }
  /** La rangée de mes amis, pour la sortie choisie. */
  | { mode: 'ride'; eventId: string; status: 'loading' | 'ok' | 'unavailable'; rows: { id: string; name: string; state: InviteState | 'sending' }[]; failure?: EventsFailure }
  /** Un ami vu à la porte : on choisit la sortie au mur. Envois et refus portent le nom de leur sortie. */
  | { mode: 'guest'; guest: Guest; sending: readonly string[]; failure?: { eventId: string; reason: EventsFailure } };

export interface WallInviteDeps {
  invites: InviteFlow;
  book: { readonly events: readonly GroupEvent[] };
  friends(): Promise<FriendsResult>;
  now(): number;
}

/** L'état d'« Inviter » au mur : qui, à quelle sortie, et les envois en cours. Sans DOM. */
export class WallInvite {
  private eventId: string | undefined;
  private friends: readonly Friend[] | undefined;
  private unavailable = false;
  /** Le dernier refus, et l'envoi qu'il concerne. */
  private failure: { key: string; reason: EventsFailure } | undefined;
  /** Les envois en cours : un ami (rangée) ou la sortie (invité). */
  private readonly sending = new Set<string>();
  /** Change à chaque ouverture : une réponse attendue pour l'écran quitté est ignorée. */
  private round = 0;
  private readonly listeners: (() => void)[] = [];

  constructor(private readonly deps: WallInviteDeps) {}

  get state(): WallInviteState {
    const guest = this.deps.invites.guest;
    if (guest) return { mode: 'guest', guest, sending: [...this.sending], ...(this.failure && { failure: { eventId: this.failure.key, reason: this.failure.reason } }) };
    const event = invitable(this.deps.book.events, this.deps.now()).find((e) => e.id === this.eventId);
    if (!event) return { mode: 'closed' };
    const status = this.unavailable ? 'unavailable' : this.friends ? 'ok' : 'loading';
    const rows = (this.friends ?? []).map((f) => ({ id: f.id, name: f.name, state: this.sending.has(f.id) ? ('sending' as const) : inviteState(event, f.id) }));
    return { mode: 'ride', eventId: event.id, status, rows, ...(this.failure && { failure: this.failure.reason }) };
  }

  onChange(cb: () => void): void {
    this.listeners.push(cb);
  }

  async openRide(eventId: string): Promise<void> {
    this.reset();
    this.eventId = eventId;
    const round = this.round;
    this.emit();
    const result = await this.deps.friends();
    if (round !== this.round) return;
    if (result.ok) this.friends = result.friends;
    else this.unavailable = true;
    this.emit();
  }

  openGuest(guest: Guest): void {
    this.reset();
    this.deps.invites.start(guest);
    this.emit();
  }

  /** Invite un ami de la rangée. */
  async send(userId: string): Promise<void> {
    const s = this.state;
    const row = s.mode === 'ride' ? s.rows.find((r) => r.id === userId) : undefined;
    if (s.mode !== 'ride' || row?.state !== 'ask') return;
    await this.sendOnce(userId, () => this.deps.invites.sendTo(s.eventId, { uid: userId, name: row.name }));
  }

  /** Invite l'ami de la porte à cette sortie, s'il reste à l'inviter. */
  async sendGuest(eventId: string): Promise<void> {
    const now = this.deps.now();
    const choice = this.deps.invites.choices(now).find((c) => c.event.id === eventId);
    if (choice?.state !== 'ask' || this.sending.has(eventId)) return;
    await this.sendOnce(eventId, () => this.deps.invites.send(eventId));
  }

  close(): void {
    this.reset();
    this.emit();
  }

  private async sendOnce(key: string, send: () => ReturnType<InviteFlow['send']>): Promise<void> {
    const round = this.round;
    this.sending.add(key);
    this.failure = undefined;
    this.emit();
    const result = await send();
    if (round !== this.round) return;
    this.sending.delete(key);
    if (!result.ok) this.failure = { key, reason: result.reason };
    this.emit();
  }

  private reset(): void {
    this.round++;
    this.deps.invites.stop();
    this.eventId = undefined;
    this.friends = undefined;
    this.unavailable = false;
    this.failure = undefined;
    this.sending.clear();
  }

  private emit(): void {
    for (const cb of this.listeners) cb();
  }
}
