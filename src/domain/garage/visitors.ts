import type { Activity } from '../progress/wardrobe/look';
import { VISITOR_PLACES } from './layout';

/** Un coureur en ligne, tel que la porte du garage a besoin de le connaître. */
export interface Visitor {
  slot: number;
  name: string;
  friend: boolean;
  riding: boolean;
  /** Son réglage me laisse le rejoindre. */
  open: boolean;
  /** Ce qu'il fait, s'il l'a dit. */
  activity?: Activity;
}

/** Ceux qu'on voit derrière la porte (mes amis, ceux qui roulent d'abord) et combien d'autres amis n'y tiennent pas. */
export function pickVisitors<T extends Visitor>(riders: readonly T[]): { shown: T[]; more: number } {
  const friends = riders.filter((r) => r.friend).sort((a, b) => Number(b.riding) - Number(a.riding));
  const shown = friends.slice(0, VISITOR_PLACES.length);
  return { shown, more: friends.length - shown.length };
}
