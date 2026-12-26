import { anchorM, helpFor, type Mate } from '../domain/group/elastic';
import { IDLE_POWER_W } from '../domain/group/follow';

/** Silence après lequel la distance d'un membre ne compte plus, en ms. */
export const MATE_SILENCE_MS = 10_000;
/** Ma distance n'est pas redite plus souvent, en ms. */
const SAY_EVERY_MS = 1000;

export interface BaladeRideDeps {
  /** Heure de l'appareil, en ms. */
  now(): number;
  /** Dit ma distance au groupe (la salle la relaie). */
  say(distanceM: number, pedalling: boolean): void;
  members(): readonly { slot: number }[];
  selfSlot(): number | undefined;
}

/**
 * Une balade en cours : ce que les autres m'ont dit de leur distance, et l'aide que j'en tire
 * (domain/group/elastic.ts). Elle ne simule rien : la composition applique l'aide à la sortie.
 */
export class BaladeRide {
  private readonly heard = new Map<number, Mate & { atMs: number }>();
  private saidMs = -Infinity;

  constructor(private readonly deps: BaladeRideDeps) {}

  hear(slot: number, distanceM: number, pedalling: boolean): void {
    this.heard.set(slot, { distanceM, pedalling, atMs: this.deps.now() });
  }

  /** Un pas de la sortie. `gapM` : mon écart au gros du groupe (négatif derrière), absent sans personne à rejoindre. */
  tick(distanceM: number, powerW: number): { help: number; gapM?: number } {
    const now = this.deps.now();
    const self = { distanceM, pedalling: powerW > IDLE_POWER_W };
    if (now - this.saidMs >= SAY_EVERY_MS) {
      this.saidMs = now;
      this.deps.say(distanceM, self.pedalling);
    }
    const others = this.mates();
    const anchor = anchorM(self, others);
    if (anchor === undefined) return { help: 0 };
    const pair = [self, ...others].filter((m) => m.pedalling).length === 2;
    return { help: helpFor(distanceM, anchor, pair), gapM: distanceM - anchor };
  }

  /** Où rejoindre en arrivant : le gros du groupe sans moi ; si personne ne pédale, le plus loin. `undefined` sans rien reçu. */
  joinAt(): number | undefined {
    const mates = this.mates();
    const [first, ...rest] = mates.filter((m) => m.pedalling);
    if (first) return anchorM(first, rest) ?? first.distanceM;
    return mates.length ? Math.max(...mates.map((m) => m.distanceM)) : undefined;
  }

  /** Tous les autres membres m'ont dit où ils sont. */
  heardAll(): boolean {
    return this.mates().length >= this.deps.members().filter((m) => m.slot !== this.deps.selfSlot()).length;
  }

  reset(): void {
    this.heard.clear();
    this.saidMs = -Infinity;
  }

  /** Les autres membres dont on a une distance fraîche. */
  private mates(): Mate[] {
    const self = this.deps.selfSlot();
    const now = this.deps.now();
    const present = new Set(this.deps.members().map((m) => m.slot));
    return [...this.heard].filter(([slot, m]) => slot !== self && present.has(slot) && now - m.atMs < MATE_SILENCE_MS).map(([, m]) => m);
  }
}
