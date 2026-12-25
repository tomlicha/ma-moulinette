import type { Wiring } from './wiring';

/**
 * Le son de la sortie (docs/superpowers/specs/2026-12-24-environnement-sonore-design.md), chargé à part. S'il ne se charge
 * pas, on roule sans : rien n'en dépend.
 */
export const composeSound = async (w: Wiring): Promise<void> => (await import('./sound-kit')).wireSound(w);
