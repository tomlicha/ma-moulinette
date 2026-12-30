/** Le Hall of fame ouvert depuis l'accueil (docs/design/segments.md) : lit les classements à l'ouverture. */
import type { SegmentsResponse } from '../infra/net/segments';

export type HallState =
  | { status: 'visitor' | 'loading' | 'error' }
  | { status: 'ready'; response: SegmentsResponse; selectedId: string | undefined };

export interface HallDeps {
  userId: () => string | undefined;
  /** Les classements de tous les segments courus ; rien sans réseau. */
  fetch: () => Promise<SegmentsResponse | undefined>;
  show: (state: HallState) => void;
}

export class HallOfFame {
  private state: HallState | undefined;
  /** Chaque ouverture a la sienne : une réponse arrivée après la fermeture est ignorée. */
  private asked = 0;

  constructor(private readonly deps: HallDeps) {}

  open(): void {
    this.asked++;
    if (!this.deps.userId()) return this.show({ status: 'visitor' });
    this.load();
  }

  retry(): void {
    if (this.state?.status === 'error') this.open();
  }

  select(segmentId: string): void {
    if (this.state?.status === 'ready') this.show({ ...this.state, selectedId: segmentId });
  }

  close(): void {
    this.asked++;
    this.state = undefined;
  }

  private load(): void {
    const asked = this.asked;
    this.show({ status: 'loading' });
    void this.deps.fetch().then((response) => {
      if (asked === this.asked) this.show(response ? { status: 'ready', response, selectedId: undefined } : { status: 'error' });
    });
  }

  private show(state: HallState): void {
    this.state = state;
    this.deps.show(state);
  }
}
