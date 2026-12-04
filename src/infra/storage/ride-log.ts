import { checkRideEntry, type RideEntry } from '../../domain/progress/ride-entry';
import type { KeyValueStore } from '../../shared/util/key-value-store';

interface LogState {
  /** Compte dont les sorties sont sur cet appareil ; `null` : jamais synchronisé. */
  owner: string | null;
  /** Dernière révision reçue du serveur. */
  rev: number;
  ids: string[];
  /** Sorties écrites sur l'appareil, pas encore confirmées par le serveur. */
  dirty: string[];
}

const INDEX = 'mamoulinette.rides';
const keyOf = (id: string) => `mamoulinette.ride.${id}`;

/**
 * Le carnet des sorties gardé sur l'appareil : une clé par sortie, plus l'index et ce qui reste à envoyer au compte.
 * Il se remplit même sans compte : à la connexion, tout part. Sans réseau (voir infra/sync/rides-client.ts).
 */
export class RideLog {
  constructor(
    private readonly store: KeyValueStore,
    private readonly log: (message: string) => void = () => {},
  ) {}

  get owner(): string | null {
    return this.state().owner;
  }

  get rev(): number {
    return this.state().rev;
  }

  get(id: string): RideEntry | undefined {
    try {
      return checkRideEntry(JSON.parse(this.store.getItem(keyOf(id)) ?? 'null'));
    } catch {
      return undefined;
    }
  }

  /** Les sorties, de la plus ancienne à la plus récente. */
  list(): RideEntry[] {
    return this.state()
      .ids.map((id) => this.get(id))
      .filter((e): e is RideEntry => e !== undefined)
      .sort((a, b) => a.startMs - b.startMs);
  }

  /** Une sortie faite sur l'appareil, nouvelle ou complétée. */
  put(entry: RideEntry): boolean {
    const checked = checkRideEntry(entry);
    if (!checked || !this.write(checked)) return false;
    const s = this.state();
    if (!s.ids.includes(checked.id)) s.ids.push(checked.id);
    if (!s.dirty.includes(checked.id)) s.dirty.push(checked.id);
    this.save(s);
    return true;
  }

  /** Sorties à envoyer, `max` au plus. */
  pending(max = Infinity): RideEntry[] {
    return this.state()
      .dirty.slice(0, max)
      .map((id) => this.get(id))
      .filter((e): e is RideEntry => e !== undefined);
  }

  /** Réponse du serveur à l'envoi de `sent` : ce qui est confirmé quitte la file, les sorties venues d'ailleurs sont écrites. */
  settle(sent: RideEntry[], res: { rev: number; rides: unknown[] }): number {
    const s = this.state();
    // Une sortie réécrite pendant l'envoi a changé de date : elle reste à envoyer. Une sortie illisible quitte la file.
    const done = new Set(sent.filter((e) => this.get(e.id)?.updatedAt === e.updatedAt).map((e) => e.id));
    s.dirty = s.dirty.filter((id) => !done.has(id) && this.get(id) !== undefined);
    let received = 0;
    for (const raw of res.rides) {
      const entry = checkRideEntry(raw);
      if (!entry) continue;
      const mine = this.get(entry.id);
      if (mine && mine.updatedAt >= entry.updatedAt) continue;
      if (!this.write(entry)) continue;
      if (!s.ids.includes(entry.id)) s.ids.push(entry.id);
      s.dirty = s.dirty.filter((id) => id !== entry.id);
      received++;
    }
    s.rev = res.rev;
    this.save(s);
    return received;
  }

  /** Les sorties de l'appareil rejoignent le compte `owner`, toutes à envoyer. */
  adopt(owner: string): void {
    const { ids } = this.state();
    this.save({ owner, rev: 0, ids, dirty: [...ids] });
  }

  /** Un autre compte prend l'appareil : on repart d'un carnet vide. */
  reset(owner: string): void {
    for (const id of this.state().ids) this.store.removeItem(keyOf(id));
    this.save({ owner, rev: 0, ids: [], dirty: [] });
  }

  /** Le compte de l'appareil n'existe plus : les sorties restent, la prochaine connexion les reprendra. */
  release(): void {
    const { ids, dirty } = this.state();
    this.save({ owner: null, rev: 0, ids, dirty });
  }

  private write(entry: RideEntry): boolean {
    try {
      this.store.setItem(keyOf(entry.id), JSON.stringify(entry));
      return true;
    } catch {
      this.log('carnet : stockage de l’appareil plein, sortie non écrite');
      return false;
    }
  }

  private state(): LogState {
    const empty: LogState = { owner: null, rev: 0, ids: [], dirty: [] };
    try {
      const raw = JSON.parse(this.store.getItem(INDEX) ?? 'null') as Partial<LogState> | null;
      if (!raw || typeof raw !== 'object') return empty;
      const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
      return {
        owner: typeof raw.owner === 'string' ? raw.owner : null,
        rev: Number.isSafeInteger(raw.rev) && raw.rev! >= 0 ? raw.rev! : 0,
        ids: texts(raw.ids),
        dirty: texts(raw.dirty),
      };
    } catch {
      return empty;
    }
  }

  private save(s: LogState): void {
    try {
      this.store.setItem(INDEX, JSON.stringify(s));
    } catch {
      this.log('carnet : stockage de l’appareil plein, index non écrit');
    }
  }
}
