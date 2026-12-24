import { pickVisitors, type Visitor } from '../domain/garage/visitors';

/** Ce que la porte demande à « rouler avec d'autres ». */
export interface DoorOnline {
  connected(): boolean;
  riders(): readonly Visitor[];
  refresh(): void;
  onChange(cb: () => void): void;
  /** La salle connaît encore ce coureur. */
  here(slot: number): boolean;
  /** Un coureur arrive ou part (`left`), ou je rentre dans la salle. */
  onRoster(cb: (left: boolean) => void): void;
  /** Le panneau « En ligne » est ouvert : la liste partagée suit sa recherche. */
  panelOpen(): boolean;
  /** Pourquoi on ne peut rejoindre personne maintenant ; `undefined` : on peut. */
  blockReason(): string | undefined;
  join(slot: number, name: string): void;
}

export interface DoorState {
  open: boolean;
  connected: boolean;
  shown: readonly Visitor[];
  more: number;
  /** Tous mes amis en ligne, au-delà de ceux qu'on voit : les tuiles du panneau. */
  friends: readonly Visitor[];
  notice?: string;
}

export interface DoorClock {
  setTimer(cb: () => void, ms: number): unknown;
  clearTimer(id: unknown): void;
}

/** Tant que la porte est ouverte, on redemande qui est là. */
export const DOOR_REFRESH_MS = 5000;

/**
 * Après une arrivée ou un départ, la porte redemande qui est là, ce délai après : la salle n'en traite qu'une demande par
 * seconde, et celle-ci arrive ainsi plus d'une seconde après toute demande partie avant la nouvelle.
 */
export const DOOR_ROSTER_MS = 1200;

/**
 * La porte du garage (docs/design/accueil-garage.md) : elle publie mes amis en ligne ; ouverte (le panneau « Avec les
 * amis »), elle redemande qui est là, et un ami qu'on veut rejoindre se rejoint (ou elle dit pourquoi pas). La liste de la
 * salle date de sa dernière réponse : qui est parti depuis n'est plus dehors, et une arrivée, ou un départ qui la concerne,
 * garage à l'écran et panneau « En ligne » fermé, la redemande.
 */
export class GarageDoor {
  private opened = false;
  private notice: string | undefined;
  private timer: unknown;
  private rosterTimer: unknown;
  /** Le garage est à l'écran (`look` puis `away`). */
  private watching = false;
  private last: DoorState = { open: false, connected: false, friends: [], shown: [], more: 0 };

  constructor(
    private readonly online: DoorOnline,
    private readonly clock: DoorClock,
    private readonly show: (state: DoorState) => void,
  ) {
    online.onChange(() => this.publish());
    online.onRoster((left) => this.roster(left));
  }

  get isOpen(): boolean {
    return this.opened;
  }

  /** Ce qu'elle a publié en dernier. */
  get state(): DoorState {
    return this.last;
  }

  /** Les amis dehors à cet instant, sans ceux que la salle ne connaît plus. */
  outside(): readonly Visitor[] {
    return this.last.shown.filter((r) => this.online.here(r.slot));
  }

  /** Un coup d'œil dehors : une seule demande, sans minuterie (les amis visibles dès l'accueil). */
  look(): void {
    this.watching = true;
    this.online.refresh();
    this.publish();
  }

  /** Le garage quitte l'écran : la liste se ferme, plus rien n'est demandé. */
  away(): void {
    this.watching = false;
    if (this.rosterTimer !== undefined) this.clock.clearTimer(this.rosterTimer);
    this.rosterTimer = undefined;
    this.close();
  }

  open(): void {
    if (this.opened) return;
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

  /** « Rejoindre », sur la tuile d'un ami. */
  join(slot: number): void {
    const r = this.present().find((v) => v.slot === slot);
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

  private roster(left: boolean): void {
    // Un départ ne compte que s'il est de ceux qu'on montre, ou s'il peut libérer une place à un ami qui attend.
    const concerned = !left || this.last.more > 0 || this.last.shown.some((r) => !this.online.here(r.slot));
    this.publish();
    if (!concerned || !this.watching || this.rosterTimer !== undefined) return; // toute une rafale pour une seule demande
    this.askLater(false);
  }

  /**
   * Panneau « En ligne » ouvert, une demande sans filtre écraserait sa recherche : on repasse. Une fois fermé, encore un
   * tour (`held`), car la salle ignorerait une demande à moins d'une seconde de la dernière du panneau.
   */
  private askLater(held: boolean): void {
    this.rosterTimer = this.clock.setTimer(() => {
      this.rosterTimer = undefined;
      const busy = this.online.panelOpen();
      if (busy || held) return this.askLater(busy);
      this.online.refresh();
    }, DOOR_ROSTER_MS);
  }

  private present(): readonly Visitor[] {
    return this.online.riders().filter((r) => this.online.here(r.slot));
  }

  private publish(): void {
    const connected = this.online.connected();
    const { friends, shown, more } = pickVisitors(connected ? this.present() : []);
    this.last = { open: this.opened, connected, friends, shown, more, notice: this.notice };
    this.show(this.last);
  }
}
