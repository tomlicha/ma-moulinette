import type { Activity } from '../progress/wardrobe/look';
import { VISITOR_PLACES } from './layout';

/** Un coureur en ligne, tel que la porte du garage a besoin de le connaître. */
export interface Visitor {
  slot: number;
  name: string;
  /** Son compte : de quoi l'inviter. */
  uid?: string;
  friend: boolean;
  riding: boolean;
  /** Son réglage me laisse le rejoindre. */
  open: boolean;
  /** Ce qu'il fait, s'il l'a dit. */
  activity?: Activity;
}

/** Mes amis en ligne (ceux qui roulent d'abord), ceux qu'on voit derrière la porte, et combien n'y tiennent pas. */
export function pickVisitors<T extends Visitor>(riders: readonly T[]): { friends: T[]; shown: T[]; more: number } {
  const friends = riders.filter((r) => r.friend).sort((a, b) => Number(b.riding) - Number(a.riding));
  const shown = friends.slice(0, VISITOR_PLACES.length);
  return { friends, shown, more: friends.length - shown.length };
}
