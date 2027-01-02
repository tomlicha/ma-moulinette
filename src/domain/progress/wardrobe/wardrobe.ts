import { sockDesign } from './sock-design';
import { PIECES, pieceById, RECORD_CHOICE, RECORD_PAINTS, RECORD_PIECE, RECORD_SLOT, SLOTS, sportFor, type Paints, type Piece, type Slot, type WardrobeSport } from './pieces';
import type { JerseyKind } from '../../segments/jerseys';
import { wearingOnSegment, type Wardrobe } from './saved';

export { EMPTY_WARDROBE, wearingOnSegment, type Wardrobe } from './saved';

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

/** Changer de maillot range celui du record. */
function withoutRecordChoice(outfit: Wardrobe['outfit']): Wardrobe['outfit'] {
  const { [RECORD_CHOICE]: _, ...rest } = outfit;
  return rest;
}

/** Le vélo de triathlon a ses roues à lui. */
const TRI_BIKE = 'velo-triathlon';

/** La tenue sans les pièces dont celle qu'elles demandent (`needs`) n'est plus portée. */
function withoutOrphans(outfit: Wardrobe['outfit']): Wardrobe['outfit'] {
  const rest = { ...outfit };
  const worn = new Set(Object.values(rest));
  for (const [slot, id] of Object.entries(rest)) {
    const needs = id === undefined ? undefined : pieceById(id)?.needs;
    if (needs !== undefined && !worn.has(needs)) delete rest[slot as Slot];
  }
  return rest;
}

/**
 * La tenue avec la pièce à son emplacement, et celle qu'elle demande (`needs`). Des roues et le vélo de triathlon ne vont
 * pas ensemble : le dernier mis l'emporte, et ce qui n'allait qu'avec le vélo rangé le suit.
 */
function putOn(outfit: Wardrobe['outfit'], piece: Piece): Wardrobe['outfit'] {
  const needed = piece.needs === undefined ? undefined : pieceById(piece.needs);
  const on = { ...(piece.slot === 'jersey' ? withoutRecordChoice(outfit) : outfit), ...(needed ? { [needed.slot]: needed.id } : {}), [piece.slot]: piece.id };
  if (on.bike === TRI_BIKE) delete on[piece.slot === 'wheels' ? 'bike' : 'wheels'];
  return withoutOrphans(on);
}

/** La tenue sans la pièce de l'emplacement, ni celles qui ne vont pas sans elle. */
function takeOff(outfit: Wardrobe['outfit'], slot: Slot): Wardrobe['outfit'] {
  const rest = { ...(slot === 'jersey' ? withoutRecordChoice(outfit) : outfit) };
  delete rest[slot];
  return withoutOrphans(rest);
}

/** Prend une pièce à un niveau et la porte, dans la tenue du sport (`sportFor`). Sans effet si ce niveau n'attend pas de choix ou ne la propose pas. */
export function choose(wardrobe: Wardrobe, level: number, currentLevel: number, pieceId: string, sport: WardrobeSport): Wardrobe {
  if (!pendingLevels(wardrobe, currentLevel).includes(level)) return wardrobe;
  const piece = offerAt(wardrobe, level).find((p) => p.id === pieceId);
  if (!piece) return wardrobe;
  const where = sportFor(piece.slot, sport);
  const taken = { ...wardrobe, choices: { ...wardrobe.choices, [level]: piece.id } };
  return withOutfit(taken, where, putOn(outfitOf(wardrobe, where), piece));
}

/** Les pièces qu'on possède, dans l'ordre du catalogue : celles données à tous, les choisies et les achetées. `rewards` : celles des défis réussis. */
export function ownedPieces(wardrobe: Wardrobe, rewards: readonly string[]): Piece[] {
  const ids = new Set([...Object.values(wardrobe.choices), ...rewards]);
  const bought = wardrobe.bought ?? {};
  return PIECES.filter((p) => p.from === 'base' || ids.has(p.id) || (p.from === 'shop' && Object.hasOwn(bought, p.id)));
}

/** Porte une pièce qu'on possède, ou revient à l'origine (`undefined`) sur un emplacement, dans la tenue du sport (`sportFor`). */
export function wear(wardrobe: Wardrobe, rewards: readonly string[], slot: Slot, pieceId: string | undefined, sport: WardrobeSport): Wardrobe {
  const where = sportFor(slot, sport);
  if (pieceId === undefined) return withOutfit(wardrobe, where, takeOff(outfitOf(wardrobe, where), slot));
  // Le maillot d'un record : retenu comme un choix, à vélo seulement ; qui le détient, seule la salle le dit.
  if (slot === 'jersey' && Object.values(RECORD_PIECE).includes(pieceId)) return where === 'bike' ? { ...wardrobe, outfit: { ...wardrobe.outfit, [RECORD_CHOICE]: 'on' } } : wardrobe;
  const piece = ownedPieces(wardrobe, rewards).find((p) => p.id === pieceId && p.slot === slot);
  return piece ? withOutfit(wardrobe, where, putOn(outfitOf(wardrobe, where), piece)) : wardrobe;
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
  const piece = pieceId === undefined ? undefined : pieceById(pieceId);
  if (pieceId !== undefined && piece?.slot !== slot) return wardrobe;
  const where = sportFor(slot, sport);
  return withOutfit(wardrobe, where, outfitWith(outfitOf(wardrobe, where), slot, piece));
}

/**
 * La tenue avec `piece` à l'emplacement `slot`, et celle qu'elle demande ; sans pièce, l'emplacement revient à l'origine, avec
 * ce qui ne va pas sans lui. Pour montrer une pièce : une roue pleine se voit sur le vélo de triathlon, le seul à la porter.
 */
export function outfitWith(outfit: Wardrobe['outfit'], slot: Slot, piece: Piece | undefined): Wardrobe['outfit'] {
  return piece ? putOn(outfit, piece) : takeOff(outfit, slot);
}

/** Les couleurs d'une tenue, zone par zone (un cuissard choisi remplace celui de la « Tenue brique »), et ses lunettes. */
export function paintsOf(outfit: Wardrobe['outfit']): Paints {
  let paints: Paints = {};
  for (const slot of SLOTS) {
    const id = outfit[slot];
    const piece = id === undefined ? undefined : pieceById(id);
    if (piece?.slot === slot) paints = { ...paints, ...piece.paint, ...piece.shape, ...(piece.logo ? { logo: piece.logo } : {}) };
    // Le personnage porte le motif que montre la case ; le nom à la verticale est celui qu'il a sans rien dire.
    if (piece?.slot === 'sock' && sockDesign(piece.id) !== 'wordmark') paints = { ...paints, sockDesign: sockDesign(piece.id) };
  }
  // Le maillot d'un record recouvre le haut, écusson et dessin de combinaison compris ; le bas reste.
  const record = RECORD_PAINTS[(outfit as Record<string, string | undefined>)[RECORD_SLOT] ?? ''];
  if (!record) return paints;
  const { logo: _, ...rest } = paints;
  return { ...rest, ...record };
}

/** La tenue avec le maillot du record qu'on détient et qu'on a choisi de porter ; sinon sans celui qu'on aurait gardé. */
export function withRecordJersey(outfit: Wardrobe['outfit'], kind: JerseyKind | undefined): Wardrobe['outfit'] {
  // `on` : au vestiaire, partout ; `polka` ou `green` : le temps d'un segment, celui-là (`wearingOnSegment`).
  const choice = outfit[RECORD_CHOICE];
  const chosen = choice === 'polka' || choice === 'green' ? choice : choice === 'on' ? kind : undefined;
  if (kind && chosen) return { ...outfit, [RECORD_SLOT]: RECORD_PIECE[chosen] };
  if (!(RECORD_SLOT in outfit)) return outfit;
  const { [RECORD_SLOT]: _, ...rest } = outfit as Record<string, string | undefined>;
  return rest;
}

/** Les couleurs des deux personnages : le cycliste avec la tenue du vélo, le coureur à pied avec celle de la course. */
export function kitsOf(wardrobe: Wardrobe, record?: JerseyKind, segment?: JerseyKind): { bike: Paints; run: Paints } {
  return { bike: paintsOf(withRecordJersey(outfitOf(wearingOnSegment(wardrobe, segment), 'bike'), segment ?? record)), run: paintsOf(outfitOf(wardrobe, 'run')) };
}
