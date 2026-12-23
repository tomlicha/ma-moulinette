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

  constructor(private readonly api: EventsApi) {
    super();
  }

  get events(): readonly GroupEvent[] {
    return this.list;
  }

  get status(): EventsStatus {
    return this.state;
  }

  async load(): Promise<void> {
    this.take(await this.api.list());
    this.emit('changed');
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
      return;
    }
    if (result.reason === 'signed-out' || result.reason === 'name') {
      this.list = [];
      this.state = result.reason;
    } else {
      this.state = 'unavailable';
    }
  }
}
