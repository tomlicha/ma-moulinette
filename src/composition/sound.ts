import type { Wiring } from './wiring';

/** Le son de la sortie (docs/superpowers/specs/2026-12-24-environnement-sonore-design.md), chargé à part : le lancement ne le paie pas. */
export function composeSound(w: Wiring): void {
  import('./sound-kit').then(
    ({ wireSound }) => wireSound(w),
    (e: unknown) => w.log(`son indisponible : ${e instanceof Error ? e.message : e}`),
  );
}
