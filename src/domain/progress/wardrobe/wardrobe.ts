import { PIECES, pieceById, SLOTS, sportFor, type Paints, type Piece, type Slot, type WardrobeSport } from './pieces';
import type { Wardrobe } from './saved';

export { EMPTY_WARDROBE, type Wardrobe } from './saved';

/**
 * Le vestiaire (docs/design/defis.md) : à chaque niveau une pièce au choix parmi trois, plus rare tous les cinq
 * niveaux ; les défis donnent les leurs. On garde les choix et la tenue ; une pièce gagnée reste.
 */

export const OFFERED = 3;
export const MILESTONE_EVERY = 5;
const FIRST_CHOICE_LEVEL = 2;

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

/** Ce qu'on porte dans un sport : la tenue du vélo, ou celle de la course (vide tant qu'on n'y a rien mis). */
export function outfitOf(wardrobe: Wardrobe, sport: WardrobeSport): Wardrobe['outfit'] {
  return sport === 'run' ? (wardrobe.runOutfit ?? {}) : wardrobe.outfit;
}

/** Le vestiaire avec la tenue d'un sport remplacée ; `runOutfit` n'existe que lorsqu'il a un contenu. */
function withOutfit(wardrobe: Wardrobe, sport: WardrobeSport, outfit: Wardrobe['outfit']): Wardrobe {
  if (sport === 'bike') return { ...wardrobe, outfit };
  const { runOutfit: _old, ...rest } = wardrobe;
  return Object.keys(outfit).length ? { ...rest, runOutfit: outfit } : rest;
}

/** Prend une pièce à un niveau et la porte, dans la tenue du sport (`sportFor`). Sans effet si ce niveau n'attend pas de choix ou ne la propose pas. */
export function choose(wardrobe: Wardrobe, level: number, currentLevel: number, pieceId: string, sport: WardrobeSport): Wardrobe {
  if (!pendingLevels(wardrobe, currentLevel).includes(level)) return wardrobe;
  const piece = offerAt(wardrobe, level).find((p) => p.id === pieceId);
  if (!piece) return wardrobe;
  const where = sportFor(piece.slot, sport);
  const taken = { ...wardrobe, choices: { ...wardrobe.choices, [level]: piece.id } };
  return withOutfit(taken, where, { ...outfitOf(wardrobe, where), [piece.slot]: piece.id });
}

/** Les pièces qu'on possède, dans l'ordre du catalogue : celles données à tous, plus les choisies. `rewards` : celles des défis réussis. */
export function ownedPieces(wardrobe: Wardrobe, rewards: readonly string[]): Piece[] {
  const ids = new Set([...Object.values(wardrobe.choices), ...rewards]);
  return PIECES.filter((p) => p.from === 'base' || ids.has(p.id));
}

/** Porte une pièce qu'on possède, ou revient à l'origine (`undefined`) sur un emplacement, dans la tenue du sport (`sportFor`). */
export function wear(wardrobe: Wardrobe, rewards: readonly string[], slot: Slot, pieceId: string | undefined, sport: WardrobeSport): Wardrobe {
  const where = sportFor(slot, sport);
  const outfit = { ...outfitOf(wardrobe, where) };
  if (pieceId === undefined) delete outfit[slot];
  else if (ownedPieces(wardrobe, rewards).some((p) => p.id === pieceId && p.slot === slot)) outfit[slot] = pieceId;
  else return wardrobe;
  return withOutfit(wardrobe, where, outfit);
}

/**
 * Essaie une pièce (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : la tenue du sport (`sportFor`) la
 * porte, sans qu'on la possède ni qu'elle soit choisie. Pour la montrer, jamais pour l'enregistrer.
 */
export function tryOn(wardrobe: Wardrobe, pieceId: string, sport: WardrobeSport): Wardrobe {
  const piece = pieceById(pieceId);
  return piece ? trySlot(wardrobe, piece.slot, piece.id, sport) : wardrobe;
}

/** La tenue avec, à l'emplacement `slot`, la pièce `pieceId` ou l'origine (`undefined`) : pour la montrer (une case du vestiaire), jamais l'enregistrer. */
export function trySlot(wardrobe: Wardrobe, slot: Slot, pieceId: string | undefined, sport: WardrobeSport): Wardrobe {
  if (pieceId !== undefined && pieceById(pieceId)?.slot !== slot) return wardrobe;
  const where = sportFor(slot, sport);
  const outfit = { ...outfitOf(wardrobe, where) };
  if (pieceId === undefined) delete outfit[slot];
  else outfit[slot] = pieceId;
  return withOutfit(wardrobe, where, outfit);
}

/** Les couleurs d'une tenue, zone par zone (un cuissard choisi remplace celui de la « Tenue brique »), et ses lunettes. */
export function paintsOf(outfit: Wardrobe['outfit']): Paints {
  let paints: Paints = {};
  for (const slot of SLOTS) {
    const id = outfit[slot];
    const piece = id === undefined ? undefined : pieceById(id);
    if (piece?.slot === slot) paints = { ...paints, ...piece.paint, ...piece.shape, ...(piece.logo ? { logo: piece.logo } : {}) };
  }
  return paints;
}

/** Les couleurs des deux personnages : le cycliste avec la tenue du vélo, le coureur à pied avec celle de la course. */
export function kitsOf(wardrobe: Wardrobe): { bike: Paints; run: Paints } {
  return { bike: paintsOf(outfitOf(wardrobe, 'bike')), run: paintsOf(outfitOf(wardrobe, 'run')) };
}
