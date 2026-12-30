import type { JerseyKind } from '../domain/segments/jerseys';

/** Un record du jour vieillit et se perd sans que la page en sache rien : on redemande toutes les 10 min. */
export const JERSEY_CHECK_MS = 600_000;

export interface RecordJerseyDeps {
  /** Le compte connecté ; rien pour un visiteur. */
  userId: () => string | undefined;
  /** Rien : pas de réponse (réseau, nom non validé). */
  fetch: () => Promise<{ jersey?: JerseyKind } | undefined>;
  changed: () => void;
  now?: () => number;
}

/** Le maillot de record que je porte : demandé au serveur, qui seul le connaît. */
export class RecordJersey {
  private kind: JerseyKind | undefined;
  private user: string | undefined;
  private readAt = -Infinity;
  private reading: Promise<void> | undefined;
  private again = false;

  constructor(private readonly deps: RecordJerseyDeps) {}

  get current(): JerseyKind | undefined {
    return this.kind;
  }

  /** Un coup d'œil, souvent : relit si le compte a changé ou si la dernière lecture date. */
  check(): void {
    if (this.deps.userId() !== this.user || (this.deps.now ?? Date.now)() - this.readAt >= JERSEY_CHECK_MS) void this.refresh();
  }

  /** Relit maintenant ; pendant une lecture, une autre suivra. */
  refresh(): Promise<void> {
    const user = this.deps.userId();
    if (user !== this.user) {
      this.user = user;
      this.set(undefined); // jamais le maillot du compte d'avant
    }
    if (!user) return Promise.resolve();
    this.readAt = (this.deps.now ?? Date.now)();
    if (this.reading) this.again = true;
    else this.reading = this.read();
    return this.reading;
  }

  private async read(): Promise<void> {
    do {
      this.again = false;
      const user = this.user;
      const answer = await this.deps.fetch();
      if (answer && user === this.user) this.set(answer.jersey);
    } while (this.again && this.user);
    this.reading = undefined;
  }

  private set(kind: JerseyKind | undefined): void {
    if (kind === this.kind) return;
    this.kind = kind;
    this.deps.changed();
  }
}
