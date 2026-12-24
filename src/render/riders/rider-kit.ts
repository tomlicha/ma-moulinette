import type { BikeModel } from '../../domain/progress/wardrobe/bike-model';
import { paintsOf } from '../../domain/progress/wardrobe/wardrobe';
import type { Look, LookSport } from '../../domain/progress/wardrobe/saved';
import type { Kit } from '../core/region-material';
import { kitFor } from './jersey';

// Comme `jersey.ts`, à part de `others.ts` : le garage habille ses amis sans charger le code du monde.

/**
 * La tenue d'un autre coureur : la couleur de la salle (maillot, et cadre à vélo), et par-dessus les pièces qu'il porte.
 * `prints` : montrer aussi son écusson ou sa combinaison, réservés aux plus proches. Le porteur est toujours nommé : mon
 * nom ne s'imprime jamais sur son dos.
 */
export function kitOfRider(r: { slot: number; name: string; sport: LookSport; outfit: Look['outfit'] }, prints: boolean): Kit {
  const { jersey, frame } = kitFor(r.slot);
  const { logo, ...paints } = paintsOf(r.outfit);
  return { jersey, ...(r.sport === 'bike' && { frame }), ...paints, ...(prints && logo && { logo }), wearer: r.name };
}

/** Le vélo qu'il monte : de quoi ne charger celui de triathlon que pour qui s'en sert. À pied, on n'en charge aucun. */
export function bikeOfRider(r: { sport: LookSport; outfit: Look['outfit'] }): BikeModel {
  return (r.sport === 'bike' && paintsOf(r.outfit).bike) || 'road';
}
