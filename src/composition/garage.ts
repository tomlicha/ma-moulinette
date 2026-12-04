import type { Wiring } from './wiring';

/**
 * Le garage de l'accueil (docs/design/accueil-garage.md) : tout est chargé à part (garage-kit.ts, puis la scène 3D), le
 * lancement n'en porte que ce module. Vient après `whatsnew` (sa pastille porte l'enveloppe), `account` (le compte se pose
 * sur l'ordinateur) et `screens` (l'accueil et le routeur). Avant son arrivée, « Rouler » part sans attendre.
 */
export function composeGarage(w: Wiring): void {
  void import('./garage-kit')
    .then((m) => m.composeGarageKit(w))
    .catch((e: unknown) => {
      w.log(`garage : chargement impossible (${e instanceof Error ? e.message : String(e)})`);
      document.querySelector<HTMLElement>('[data-view="accueil"] .home')?.setAttribute('data-garage', 'failed');
      document.getElementById('garage-loading')?.setAttribute('hidden', '');
    });
}
