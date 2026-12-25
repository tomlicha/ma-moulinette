/** La tenue d'un autre coureur : la couleur de sa place, et par-dessus les pièces qu'il a choisies. */
import type { LookSport } from '../../domain/progress/wardrobe/look';
import type { Wardrobe } from '../../domain/progress/wardrobe/saved';
import { paintsOf } from '../../domain/progress/wardrobe/wardrobe';
import type { Kit } from '../core/region-material';
import { kitFor } from './jersey';

export interface KitRider {
  slot: number;
  /** Imprimé au dos de sa combinaison : jamais le mien. */
  name: string;
  sport: LookSport;
  outfit: Wardrobe['outfit'];
}

/** `prints` : avec l'écusson ou la combinaison (les coureurs proches seulement, ils coûtent des textures). */
export function kitOfRider(r: KitRider, prints: boolean): Kit {
  const place = kitFor(r.slot);
  const { logo, ...paints } = paintsOf(r.outfit);
  return { ...(r.sport === 'run' ? { jersey: place.jersey } : place), ...paints, ...(prints && logo ? { logo } : {}), wearer: r.name };
}
