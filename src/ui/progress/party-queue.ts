/** Les fêtes de niveau à la file : une à la fois, après le remplissage de la barre, et jamais pendant qu'il faut l'écran. */
export const RETRY_MS = 500;

export interface PartyQueueDeps<T> {
  show: (item: T) => void;
  hide: () => void;
  /** Vrai tant que l'écran doit rester à ce qui s'y passe (un carrefour à choisir). */
  busy: () => boolean;
  delayMs: number;
  ms: number;
}

export class PartyQueue<T> {
  private readonly items: T[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private showing = false;

  constructor(private readonly deps: PartyQueueDeps<T>) {}

  push(items: readonly T[]): void {
    this.items.push(...items);
    if (this.timer === undefined) this.wait();
  }

  clear(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.items.length = 0;
    if (this.showing) this.deps.hide();
    this.showing = false;
  }

  private wait(): void {
    this.timer = this.items.length ? setTimeout(() => this.start(), this.deps.delayMs) : undefined;
  }

  private start(): void {
    if (this.deps.busy()) {
      this.timer = setTimeout(() => this.start(), RETRY_MS);
      return;
    }
    this.showing = true;
    this.deps.show(this.items.shift()!);
    this.timer = setTimeout(() => {
      this.showing = false;
      this.deps.hide();
      this.wait();
    }, this.deps.ms);
  }
}
