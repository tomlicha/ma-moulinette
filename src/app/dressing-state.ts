import type { ClosetContent } from '../domain/progress/wardrobe/closet-content';
import type { Slot, WardrobeSport } from '../domain/progress/wardrobe/pieces';
import type { Figure } from '../shared/figure';

/**
 * Le vestiaire du garage (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : ce que le panneau montre, et
 * les gestes qu'il signale. `GarageDressing` (app) tient l'état ; la Vue (ui/home/garage-wardrobe-view.ts) l'affiche.
 */
export interface DressState {
  mode: 'outfit' | 'choice';
  slot: Slot;
  page: number;
  /** La pièce offerte qu'il porte à l'essai. */
  trying: string | undefined;
  content: ClosetContent;
}

export interface WardrobeSignals {
  slot(slot: Slot): void;
  wear(slot: Slot, pieceId: string | undefined): void;
  page(delta: -1 | 1): void;
  /** Ouvrir le choix de la pièce d'un niveau. */
  choice(): void;
  tryOn(pieceId: string): void;
  take(pieceId: string): void;
  later(): void;
  figure(f: Figure): void;
  sport(s: WardrobeSport): void;
  close(): void;
}
