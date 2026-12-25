import type { Wiring } from './wiring';

/**
 * Ce que les autres voient de moi dans le monde (docs/design/salle.md) : mon allure (sport, tenue, activité), et ma
 * place tant que la page est connectée, même à l'arrêt. Chargé juste après le lancement.
 */
export function composePresence(w: Wiring): void {
  void import('./presence-kit').then((m) => m.startPresence(w)).catch((e: unknown) => w.log(`présence indisponible (${e instanceof Error ? e.message : String(e)})`));
}
