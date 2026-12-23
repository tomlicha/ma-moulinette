/**
 * Les fêtes de niveau à la file : une à la fois, après le remplissage de la barre, et jamais pendant qu'il faut l'écran. Si
 * l'écran est réclamé pendant l'une d'elles, elle se retire et revient entière ensuite.
 */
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
    const item = this.items.shift()!;
    this.showing = true;
    this.deps.show(item);
    this.watch(item, 0);
  }

  /** Jusqu'à la fin de la fête, l'écran peut lui être repris. */
  private watch(item: T, elapsed: number): void {
    const step = Math.min(RETRY_MS, this.deps.ms - elapsed);
    this.timer = setTimeout(() => {
      const over = elapsed + step >= this.deps.ms;
      if (!over && !this.deps.busy()) return this.watch(item, elapsed + step);
      this.showing = false;
      this.deps.hide();
      if (over) return this.wait();
      this.items.unshift(item);
      this.timer = setTimeout(() => this.start(), RETRY_MS);
    }, step);
  }
}
