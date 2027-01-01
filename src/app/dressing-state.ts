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
  /** La case « Casque chrono » est ouverte : la grille ne montre que les casques de chrono. */
  group: boolean;
  /** La pièce offerte, ou à vendre, qu'il porte à l'essai. */
  trying: string | undefined;
  /** « Acheter » a été touché une fois : le deuxième toucher achète. */
  confirming: boolean;
  content: ClosetContent;
}

export interface WardrobeSignals {
  slot(slot: Slot): void;
  wear(slot: Slot, pieceId: string | undefined): void;
  page(delta: -1 | 1): void;
  /** Ouvrir ou refermer la case des casques de chrono. */
  group(open: boolean): void;
  /** Ouvrir le choix de la pièce d'un niveau. */
  choice(): void;
  tryOn(pieceId: string): void;
  /** Essayer une pièce de la boutique. */
  shop(pieceId: string): void;
  /** « Acheter » la pièce essayée : arme la confirmation, puis achète. */
  buy(pieceId: string): void;
  take(pieceId: string): void;
  later(): void;
  figure(f: Figure): void;
  sport(s: WardrobeSport): void;
  close(): void;
}
