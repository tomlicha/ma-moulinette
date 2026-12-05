import type { Wiring } from './wiring';

/**
 * Le garage de l'accueil (docs/design/accueil-garage.md) : tout est chargé à part (garage-kit.ts, puis la scène 3D), le
 * lancement n'en porte que ce module. La scène passe avant tout le reste de la 3D (`garageGate`). Vient après `whatsnew` (sa pastille porte l'enveloppe), `account` (le compte se pose
 * sur l'ordinateur) et `screens` (l'accueil et le routeur). Avant son arrivée, « Rouler » part sans attendre.
 */
export function composeGarage(w: Wiring): void {
  // La scène (et three.js) se demande en même temps que son ensemble, pas après lui.
  void import('../render/garage/garage-view').catch(() => {}); // l'échec se dit dans garage-kit
  void import('./garage-kit')
    .then((m) => m.composeGarageKit(w))
    .catch((e: unknown) => {
      w.garageGate.open();
      w.log(`garage : chargement impossible (${e instanceof Error ? e.message : String(e)})`);
      document.querySelector<HTMLElement>('[data-view="accueil"] .home')?.setAttribute('data-garage', 'failed');
      document.getElementById('garage-loading')?.setAttribute('hidden', '');
    });
}
