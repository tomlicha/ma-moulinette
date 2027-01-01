import { SHOP_PIECES } from '../wardrobe/pieces';
import { wear, type Wardrobe } from '../wardrobe/wardrobe';

/**
 * Le porte-gouttes (docs/superpowers/specs/2026-12-31-boutique-design.md). Le gagné se recalcule du carnet
 * (`earnings.ts`) ; seuls les achats sont gardés, avec le prix payé, dans le vestiaire.
 */

/** Ce qu'il reste à dépenser. Jamais sous zéro : deux appareils hors ligne peuvent avoir dépensé les mêmes gouttes. */
export function balanceOf(earned: number, bought: Wardrobe['bought']): number {
  return Math.max(0, Object.values(bought ?? {}).reduce((rest, price) => rest - price, earned));
}

/** « Acheter » en deux touchers : le premier arme, le deuxième achète ; sans assez de gouttes, ni l'un ni l'autre. */
export function pressBuy(armed: boolean, price: number, balance: number): { armed: boolean; buy: boolean } {
  const enough = balance >= price;
  return { armed: enough && !armed, buy: enough && armed };
}

/** Achète une pièce à vendre et la porte. Sans effet si elle n'est pas à vendre, déjà achetée, ou trop chère. */
export function buy(wardrobe: Wardrobe, pieceId: string, earned: number): Wardrobe {
  const piece = SHOP_PIECES.find((p) => p.id === pieceId);
  if (piece?.price === undefined || Object.hasOwn(wardrobe.bought ?? {}, pieceId) || balanceOf(earned, wardrobe.bought) < piece.price) return wardrobe;
  return wear({ ...wardrobe, bought: { ...wardrobe.bought, [pieceId]: piece.price } }, [], piece.slot, pieceId, 'bike');
}
