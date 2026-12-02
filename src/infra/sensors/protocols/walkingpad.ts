/**
 * KingSmith WalkingPad (A1, R1, R2, C1, P1, et les tapis Xiaomi qui en dérivent) : protocole propre sur le service
 * 0xFE00, hors FTMS. On demande l'état (écriture sur 0xFE02), le tapis répond par une notification (0xFE01).
 * Format relevé par la bibliothèque libre ph4-walkingpad ; les modèles récents (Z1, C2…) parlent aussi FTMS.
 *
 * Réponse d'état, 3 octets par compteur en gros-boutiste :
 *   F8 A2 | état de la bande | vitesse (0,1 km/h) | mode | durée (s, 3) | distance (10 m, 3) | pas (3) | …
 */

/** Demande d'état : F7 A2 00 00, somme de contrôle, FD. */
export const WALKINGPAD_ASK_STATS = Uint8Array.of(0xf7, 0xa2, 0x00, 0x00, 0xa2, 0xfd);

export interface WalkingPadStatus {
  /** 0 arrêt, 1 en marche, 5 veille, 9 démarrage. */
  beltState: number;
  speedKmh: number;
  durationS: number;
  distanceM: number;
  steps: number;
}

const u24be = (b: Uint8Array, i: number) => (b[i]! << 16) | (b[i + 1]! << 8) | b[i + 2]!;

/** Lit une réponse d'état ; `undefined` pour les autres messages du tapis (réglages, accusés). */
export function decodeWalkingPadStatus(b: Uint8Array): WalkingPadStatus | undefined {
  if (b.length < 14 || b[0] !== 0xf8 || b[1] !== 0xa2) return undefined;
  const beltState = b[2]!;
  return {
    beltState,
    // Bande arrêtée ou en veille : la dernière consigne reste affichée, mais personne n'avance.
    speedKmh: beltState === 1 ? b[3]! / 10 : 0,
    durationS: u24be(b, 5),
    distanceM: u24be(b, 8) * 10,
    steps: u24be(b, 11),
  };
}

/**
 * Cadence (pas par minute) d'après un compteur de pas cumulé : la pente sur une fenêtre glissante de quelques
 * secondes. Le WalkingPad ne donne pas de cadence ; il compte les pas.
 */
export class StepRate {
  private samples: { t: number; steps: number }[] = [];

  constructor(private readonly windowMs = 6000) {}

  /** Ajoute un relevé (`t` en ms) ; rend la cadence, ou `undefined` tant que la fenêtre est trop courte. */
  push(t: number, steps: number): number | undefined {
    const last = this.samples.at(-1);
    if (last && steps < last.steps) this.samples = []; // compteur remis à zéro (nouvelle séance du tapis)
    this.samples.push({ t, steps });
    while (this.samples.length > 2 && t - this.samples[1]!.t >= this.windowMs) this.samples.shift();
    const first = this.samples[0]!;
    const dt = t - first.t;
    if (dt < this.windowMs / 2) return undefined;
    return ((steps - first.steps) / dt) * 60_000;
  }

  reset(): void {
    this.samples = [];
  }
}
