import type { EffortUpload } from '../../domain/segments/upload';
import type { EffortsResponse } from '../net/segments';
import type { KeyValueStore } from '../../shared/util/key-value-store';

const KEY = 'mamoulinette.segments.outbox';
const KEPT = 200;
/** Sous la limite de requêtes d'un appel au Worker (server/segments.ts), avec de la marge. */
const PER_SEND = 10;

type Effort = Omit<EffortUpload, 'ageMs'>;
interface Waiting {
  userId: string;
  atMs: number;
  effort: Effort;
}

/** Les temps bouclés qui attendent de partir : gardés sur l'appareil tant que le serveur ne les a pas pris. */
export class SegmentOutbox {
  constructor(private readonly store: KeyValueStore, private readonly clock: () => number = () => Date.now()) {}

  add(userId: string, effort: Effort): void {
    this.write([...this.read(), { userId, atMs: this.clock(), effort }].slice(-KEPT));
  }

  /** Envoie ce qui attend pour ce compte (et jette ce qui est à un autre). Rien : rien n'est parti. */
  async flush(userId: string, send: (efforts: EffortUpload[]) => Promise<EffortsResponse | undefined>): Promise<EffortsResponse | undefined> {
    this.write(this.read().filter((w) => w.userId === userId));
    const out: EffortsResponse = { accepted: [], rejected: [] };
    let sent = false;
    for (;;) {
      const batch = this.read().slice(0, PER_SEND);
      if (!batch.length) return out;
      const res = await send(batch.map((w) => ({ ...w.effort, ageMs: Math.max(0, this.clock() - w.atMs) })));
      if (!res) return sent ? out : undefined;
      sent = true;
      out.accepted.push(...res.accepted);
      out.rejected.push(...res.rejected);
      // Relu : un temps a pu s'ajouter pendant l'envoi.
      const done = new Set([...res.accepted.map((a) => a.id), ...res.rejected]);
      const left = this.read();
      const kept = left.filter((w) => !done.has(w.effort.id));
      this.write(kept);
      if (kept.length === left.length) return out;
    }
  }

  private read(): Waiting[] {
    try {
      const list: unknown = JSON.parse(this.store.getItem(KEY) ?? '[]');
      return Array.isArray(list) ? (list as Waiting[]) : [];
    } catch {
      return [];
    }
  }

  private write(list: Waiting[]): void {
    try {
      this.store.setItem(KEY, JSON.stringify(list));
    } catch {
      // stockage plein ou refusé : le temps reste affiché, il n'est pas gardé
    }
  }
}
