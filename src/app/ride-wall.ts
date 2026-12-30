import { signEvent } from '../domain/group/calendar';
import { wallPage, wallRides, wallSelection, wallStep } from '../domain/group/ride-wall';
import type { Visitor } from '../domain/garage/visitors';
import type { EventChange, EventsFailure } from '../infra/net/events';
import type { GroupEvent } from '../infra/net/events-protocol';
import type { EventsStatus } from './events-book';

/** Le carnet des rendez-vous, vu du mur. */
export interface WallBook {
  readonly events: readonly GroupEvent[];
  readonly status: EventsStatus;
  readonly canPlan: boolean;
  change(c: EventChange): Promise<{ ok: true } | { ok: false; reason: EventsFailure }>;
}

export interface WallDeps {
  book: WallBook;
  friends(): readonly Visitor[];
  /** Pourquoi la porte vient de refuser de rejoindre un ami. */
  doorNotice(): string | undefined;
  now(): number;
  /** La mienne vient d'être annulée. */
  cancelled(id: string): void;
}

export interface WallState {
  open: boolean;
  /** La page montrée : trois sorties au plus. */
  rides: readonly GroupEvent[];
  selected?: GroupEvent | undefined;
  hasPrev: boolean;
  hasNext: boolean;
  /** L'ami dont la barre parle, à la place de la sortie. */
  friend?: Visitor | undefined;
  /** « Annuler la sortie » attend un second toucher. */
  confirming: boolean;
  failure?: EventsFailure | undefined;
  notice?: string | undefined;
}

/** Par quoi on arrive au mur : une affiche, ou un ami derrière la porte (sa place). */
export interface WallEntry {
  ride?: string;
  friend?: number;
}

type RideAction = 'join' | 'leave' | 'decline' | 'cancel';

/** L'état du mur des sorties : ouvert ou non, la sortie choisie, et les gestes en cours. Sans DOM. */
export class RideWall {
  private opened = false;
  private picked: string | undefined;
  private friend: Visitor | undefined;
  private confirmingId: string | undefined;
  private failed: { id: string; reason: EventsFailure } | undefined;
  private notice: string | undefined;
  private busy = false;
  private readonly listeners: (() => void)[] = [];

  constructor(private readonly deps: WallDeps) {}

  get state(): WallState {
    const all = this.rides();
    const selected = this.opened ? this.selected(all) : undefined;
    const page = wallPage(all, selected?.id);
    const friend = this.present();
    return {
      open: this.opened,
      ...page,
      selected,
      friend,
      confirming: !!selected && this.confirmingId === selected.id,
      failure: this.failed?.id === selected?.id ? this.failed?.reason : undefined,
      // La porte garde son refus jusqu'à sa prochaine ouverture : il ne parle que de l'ami de la barre.
      notice: this.notice ?? (friend && this.deps.doorNotice()),
    };
  }

  onChange(cb: () => void): void {
    this.listeners.push(cb);
  }

  open(at?: WallEntry): void {
    this.forget();
    this.opened = true;
    this.picked = this.choose(this.rides(), at?.ride);
    this.friend = at?.friend === undefined ? undefined : this.deps.friends().find((f) => f.slot === at.friend);
    this.emit();
  }

  close(): void {
    this.forget();
    this.opened = false;
    this.picked = undefined;
    this.emit();
  }

  pick(id: string): void {
    this.forget();
    this.picked = id;
    this.emit();
  }

  step(dir: -1 | 1): void {
    const all = this.rides();
    const next = wallStep(all, this.selected(all)?.id, dir);
    if (next !== undefined) this.pick(next);
  }

  /** Un geste sur la sortie choisie ; annuler demande un second toucher. */
  async act(action: RideAction): Promise<void> {
    const event = this.state.selected;
    if (this.busy || !event) return;
    this.failed = undefined;
    this.notice = undefined;
    if (action === 'cancel' && this.confirmingId !== event.id) {
      this.confirmingId = event.id;
      return this.emit();
    }
    this.confirmingId = undefined;
    this.busy = true;
    const id = event.id;
    const change: EventChange = action === 'join' ? { join: id } : action === 'leave' ? { leave: id } : action === 'decline' ? { decline: id } : { cancel: id };
    const result = await this.deps.book.change(change);
    this.busy = false;
    if (!result.ok) this.failed = { id, reason: result.reason };
    else if (action === 'cancel') this.deps.cancelled(id);
    this.emit();
  }

  /** Une phrase dans la barre, jusqu'au prochain choix. */
  say(notice: string): void {
    this.notice = notice;
    this.emit();
  }

  /** Le carnet, les amis ou l'heure ont changé. */
  refresh(): void {
    if (this.opened) this.picked = this.choose(this.rides(), this.picked);
    this.friend = this.present();
    this.emit();
  }

  private rides(): GroupEvent[] {
    return wallRides(this.deps.book.events, this.deps.now());
  }

  private choose(all: readonly GroupEvent[], wanted: string | undefined): string | undefined {
    return wallSelection(all.map((e) => e.id), wanted, signEvent(all, this.deps.now())?.event.id);
  }

  private selected(all: readonly GroupEvent[]): GroupEvent | undefined {
    const id = this.choose(all, this.picked);
    return all.find((e) => e.id === id);
  }

  /** L'ami de la barre, s'il est toujours là : le même compte (ou le même nom), pas seulement la même place. */
  private present(): Visitor | undefined {
    const wanted = this.friend;
    return wanted && this.deps.friends().find((f) => (wanted.uid === undefined ? f.name === wanted.name : f.uid === wanted.uid));
  }

  private forget(): void {
    this.friend = undefined;
    this.confirmingId = undefined;
    this.failed = undefined;
    this.notice = undefined;
  }

  private emit(): void {
    for (const cb of this.listeners) cb();
  }
}
