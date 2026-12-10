import type { KeyValueStore } from '../shared/util/key-value-store';

/**
 * Ce que chaque service relié au compte répond (connecté ou non) : toutes les réponses sont rendues d'un coup, pour que le
 * menu du compte ne se remplisse pas ligne par ligne, et gardées pour qu'il s'affiche juste dès l'ouverture suivante.
 */
export type IntegrationId = 'final-surge' | 'trainingpeaks' | 'garmin' | 'intervals' | 'nolio';

/** `configured: false` : le serveur n'a pas les clés du service. */
export interface IntegrationStatus { connected: boolean; configured?: boolean }

export type IntegrationStatusMap = Partial<Record<IntegrationId, IntegrationStatus>>;

const KEY = 'mm:integration-statuses';

export class IntegrationStatuses {
  private pending: { userId: string; changed: Set<IntegrationId>; done: Promise<IntegrationStatusMap> } | undefined;

  constructor(
    private readonly sources: Record<IntegrationId, () => Promise<IntegrationStatus>>,
    private readonly store: KeyValueStore,
  ) {}

  /** Le dernier état connu de ce compte, sans rien demander. */
  known(userId: string): IntegrationStatusMap {
    try {
      const saved = JSON.parse(this.store.getItem(KEY) ?? 'null') as { userId: string; statuses: IntegrationStatusMap } | null;
      return saved?.userId === userId ? saved.statuses : {};
    } catch {
      return {};
    }
  }

  /** Redemande tous les services ; un service muet garde son dernier état connu. */
  refresh(userId: string): Promise<IntegrationStatusMap> {
    if (this.pending?.userId === userId) return this.pending.done;
    const changed = new Set<IntegrationId>();
    const ids = Object.keys(this.sources) as IntegrationId[];
    const done = Promise.allSettled(ids.map((id) => this.sources[id]())).then((answers) => {
      if (this.pending?.done === done) this.pending = undefined;
      const statuses = this.known(userId);
      answers.forEach((answer, i) => {
        const id = ids[i]!;
        if (answer.status === 'fulfilled' && !changed.has(id)) statuses[id] = answer.value;
      });
      this.save(userId, statuses);
      return statuses;
    });
    this.pending = { userId, changed, done };
    return done;
  }

  /** Une fenêtre vient de connecter ou de déconnecter un service. */
  set(userId: string, id: IntegrationId, connected: boolean): void {
    if (this.pending?.userId === userId) this.pending.changed.add(id);
    const statuses = this.known(userId);
    statuses[id] = { ...statuses[id], connected };
    this.save(userId, statuses);
  }

  private save(userId: string, statuses: IntegrationStatusMap): void {
    try {
      this.store.setItem(KEY, JSON.stringify({ userId, statuses }));
    } catch {
      /* Stockage plein : le menu redemandera. */
    }
  }
}
