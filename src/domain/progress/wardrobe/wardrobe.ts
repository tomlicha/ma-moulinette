import { PIECES, pieceById, SLOTS, type Paints, type Piece, type Slot } from './pieces';

/**
 * Le vestiaire (docs/design/defis.md) : à chaque niveau une pièce au choix parmi trois, plus rare tous les cinq
 * niveaux ; les défis donnent les leurs. On garde les choix et la tenue ; une pièce gagnée reste.
 */

export const OFFERED = 3;
export const MILESTONE_EVERY = 5;
const FIRST_CHOICE_LEVEL = 2;

export interface Wardrobe {
  /** La pièce prise à chaque niveau, par niveau. */
  choices: Record<number, string>;
  /** Ce qu'on porte ; un emplacement vide garde la tenue d'origine. */
  outfit: Partial<Record<Slot, string>>;
}

export const EMPTY_WARDROBE: Wardrobe = { choices: {}, outfit: {} };

/** Les niveaux atteints dont la pièce n'est pas encore choisie, le plus ancien d'abord. */
export function pendingLevels(wardrobe: Wardrobe, level: number): number[] {
  const out: number[] = [];
  for (let n = FIRST_CHOICE_LEVEL; n <= level; n++) if (wardrobe.choices[n] === undefined) out.push(n);
  return out;
}

/** Les pièces proposées à un niveau : les premières du catalogue qu'on n'a pas prises. Celles qu'on laisse reviendront. */
export function offerAt(wardrobe: Wardrobe, level: number): Piece[] {
  const from = level % MILESTONE_EVERY === 0 ? 'milestone' : 'level';
  const taken = new Set(Object.values(wardrobe.choices));
  return PIECES.filter((p) => p.from === from && !taken.has(p.id)).slice(0, OFFERED);
}

/** Prend une pièce à un niveau et la porte. Sans effet si ce niveau n'attend pas de choix ou ne la propose pas. */
export function choose(wardrobe: Wardrobe, level: number, currentLevel: number, pieceId: string): Wardrobe {
  if (!pendingLevels(wardrobe, currentLevel).includes(level)) return wardrobe;
  const piece = offerAt(wardrobe, level).find((p) => p.id === pieceId);
  if (!piece) return wardrobe;
  return { choices: { ...wardrobe.choices, [level]: piece.id }, outfit: { ...wardrobe.outfit, [piece.slot]: piece.id } };
}

/** Les pièces qu'on possède, dans l'ordre du catalogue. `rewards` : celles des défis réussis. */
export function ownedPieces(wardrobe: Wardrobe, rewards: readonly string[]): Piece[] {
  const ids = new Set([...Object.values(wardrobe.choices), ...rewards]);
  return PIECES.filter((p) => ids.has(p.id));
}

/** Porte une pièce qu'on possède, ou revient à l'origine (`undefined`) sur un emplacement. */
export function wear(wardrobe: Wardrobe, rewards: readonly string[], slot: Slot, pieceId: string | undefined): Wardrobe {
  const outfit = { ...wardrobe.outfit };
  if (pieceId === undefined) delete outfit[slot];
  else if (ownedPieces(wardrobe, rewards).some((p) => p.id === pieceId && p.slot === slot)) outfit[slot] = pieceId;
  else return wardrobe;
  return { ...wardrobe, outfit };
}

/** Les couleurs d'une tenue, zone par zone : un cuissard choisi remplace celui de la « Tenue brique ». */
export function paintsOf(outfit: Wardrobe['outfit']): Paints {
  let paints: Paints = {};
  for (const slot of SLOTS) {
    const id = outfit[slot];
    const piece = id === undefined ? undefined : pieceById(id);
    if (piece?.slot === slot) paints = { ...paints, ...piece.paint };
  }
  return paints;
}
