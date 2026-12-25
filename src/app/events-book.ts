import type { EventChange, EventsFailure, EventsResult } from '../infra/net/events';
import type { GroupEvent } from '../infra/net/events-protocol';
import { TypedEmitter } from '../shared/util/typed-emitter';

export interface EventsApi {
  list(): Promise<EventsResult>;
  change(change: EventChange): Promise<EventsResult>;
}

/** `unknown` : pas encore lue ; `unavailable` : le serveur n'a pas répondu, on garde ce qu'on avait. */
export type EventsStatus = 'unknown' | 'ok' | 'signed-out' | 'name' | 'unavailable';

/** Les rendez-vous de groupe que je vois, et ce que j'en fais : relire, programmer, m'inscrire, annuler. */
export class EventsBook extends TypedEmitter<{ changed: [] }> {
  private list: readonly GroupEvent[] = [];
  private state: EventsStatus = 'unknown';
  private read = false;
  private askedAt = -Infinity;

  constructor(
    private readonly api: EventsApi,
    private readonly now: () => number = Date.now,
  ) {
    super();
  }

  get events(): readonly GroupEvent[] {
    return this.list;
  }

  get status(): EventsStatus {
    return this.state;
  }

  /** De quoi programmer : la liste lue, ou un serveur muet après l'avoir lue (le formulaire reste, l'envoi dira l'échec). */
  get canPlan(): boolean {
    return this.state === 'ok' || (this.state === 'unavailable' && this.read);
  }

  async load(): Promise<void> {
    this.askedAt = this.now();
    this.take(await this.api.list());
    this.emit('changed');
  }

  /** Relit si la dernière lecture a `maxAgeMs` ou plus : une invitation arrive sans rien toucher. Sans compte, rien à relire. */
  async refresh(maxAgeMs: number): Promise<void> {
    if (this.state === 'signed-out' || this.state === 'name' || this.now() - this.askedAt < maxAgeMs) return;
    await this.load();
  }

  async change(change: EventChange): Promise<{ ok: true } | { ok: false; reason: EventsFailure }> {
    const result = await this.api.change(change);
    if (result.ok) {
      this.take(result);
      this.emit('changed');
      return { ok: true };
    }
    // Refusé : la liste montrée n'est sans doute plus la bonne (complet, annulé entre-temps).
    await this.load();
    return { ok: false, reason: result.reason };
  }

  private take(result: EventsResult): void {
    if (result.ok) {
      this.list = result.events;
      this.state = 'ok';
      this.read = true;
      return;
    }
    if (result.reason === 'signed-out' || result.reason === 'name') {
      this.list = [];
      this.state = result.reason;
      this.read = false;
    } else {
      this.state = 'unavailable';
    }
  }
}
