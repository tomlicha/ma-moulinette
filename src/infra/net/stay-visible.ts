/**
 * Rester visible tant qu'on est connecté, sans tenir la salle éveillée : elle garde ma place à l'arrêt, je ne la dis que
 * si elle ne la sait pas (connexion neuve, place changée, sortie coupée sans arrêt) ; le reste du temps, un signe de vie
 * auquel l'hébergeur répond sans la réveiller. Chargé à part (budget du lancement).
 */
import type { NetPosition } from '../../domain/course/track';
import { IDLE_SEND_EVERY_MS, type WorldClient } from './world-client';

/** Cadence du signe de vie (voir `shared/protocol/ping.ts`), en ms. */
export const PING_EVERY_MS = 30_000;

export class StayVisible {
  private pingedAt = -Infinity;

  constructor(
    private readonly world: WorldClient,
    /** Où se tenir tant qu'on n'a pas roulé : le même objet tant que la place ne change pas. */
    private readonly parkedAt: () => NetPosition | undefined,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** À appeler régulièrement, et à chaque message reçu (un onglet caché ralentit ses minuteries, pas sa connexion). */
  check(): void {
    const w = this.world;
    if (w.status !== 'online') {
      this.pingedAt = -Infinity;
      return;
    }
    const t = this.now();
    if (t - this.pingedAt >= PING_EVERY_MS) {
      this.pingedAt = t;
      w.signOfLife();
    }
    if (t - w.sentAt < IDLE_SEND_EVERY_MS) return;
    const pos = w.lastPos ?? this.parkedAt();
    if (!pos || pos === w.parkedSent) return;
    const moved = w.lastPos;
    w.update({ pos, speedMs: 0, powerW: 0, cadenceRpm: 0, riding: false }, true);
    w.lastPos = moved; // une place d'attente ne devient pas la sienne : le parcours choisi peut encore changer
  }
}
