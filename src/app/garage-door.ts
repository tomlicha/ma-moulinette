import { pickVisitors, type Visitor } from '../domain/garage/visitors';

/** Ce que la porte demande à « rouler avec d'autres ». */
export interface DoorOnline {
  connected(): boolean;
  riders(): readonly Visitor[];
  refresh(): void;
  onChange(cb: () => void): void;
  /** Pourquoi on ne peut rejoindre personne maintenant ; `undefined` : on peut. */
  blockReason(): string | undefined;
  join(slot: number, name: string): void;
}

export interface DoorState {
  open: boolean;
  connected: boolean;
  shown: readonly Visitor[];
  more: number;
  notice?: string;
}

export interface DoorClock {
  setTimer(cb: () => void, ms: number): unknown;
  clearTimer(id: unknown): void;
}

/** Tant que la liste est ouverte, on redemande qui est là. */
export const DOOR_REFRESH_MS = 5000;

/**
 * La porte du garage (docs/design/accueil-garage.md) : elle publie les amis qu'on voit dehors ; sa liste ouverte, elle
 * redemande qui est là, et un ami touché se rejoint (ou dit pourquoi pas).
 */
export class GarageDoor {
  private opened = false;
  private notice: string | undefined;
  private timer: unknown;

  constructor(
    private readonly online: DoorOnline,
    private readonly clock: DoorClock,
    private readonly show: (state: DoorState) => void,
  ) {
    online.onChange(() => this.publish());
  }

  get open(): boolean {
    return this.opened;
  }

  /** Un coup d'œil dehors : une seule demande, sans minuterie (les amis visibles dès l'accueil). */
  look(): void {
    this.online.refresh();
    this.publish();
  }

  toggle(): void {
    if (this.opened) return this.close();
    this.opened = true;
    this.notice = undefined;
    this.ask();
    this.publish();
  }

  close(): void {
    if (!this.opened) return;
    this.opened = false;
    if (this.timer !== undefined) this.clock.clearTimer(this.timer);
    this.timer = undefined;
    this.publish();
  }

  /** Un ami touché. */
  pick(slot: number): void {
    const r = this.online.riders().find((v) => v.slot === slot);
    if (!r) return;
    const why = !r.riding ? `${r.name} ne roule pas pour le moment.` : !r.open ? `${r.name} n’accepte pas d’être rejoint.` : this.online.blockReason();
    if (why) {
      this.notice = why;
      return this.publish();
    }
    this.close();
    this.online.join(r.slot, r.name);
  }

  private ask(): void {
    this.online.refresh();
    this.timer = this.clock.setTimer(() => this.ask(), DOOR_REFRESH_MS);
  }

  private publish(): void {
    const connected = this.online.connected();
    const { shown, more } = pickVisitors(connected ? this.online.riders() : []);
    this.show({ open: this.opened, connected, shown, more, notice: this.notice });
  }
}
