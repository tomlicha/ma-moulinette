import type { ChallengeState } from '../challenges/challenges';
import type { Level } from '../level';
import type { Figure } from '../../../shared/figure';
import { CHRONO_HELMETS } from './helmet-model';
import { recordCard, type Piece, type Slot, type WardrobeSport } from './pieces';
import type { JerseyKind } from '../../segments/jerseys';

/**
 * Ce que le vestiaire montre (docs/design/defis.md) : le niveau, les pièces qu'on possède, la tenue du sport, le
 * personnage, le choix d'un niveau en attente et les défis. L'écran du vestiaire et celui du garage le lisent.
 */
export interface ClosetContent {
  level: Level;
  owned: Piece[];
  /** Le sport du garage : la tenue et les emplacements montrés sont les siens. */
  sport: WardrobeSport;
  /** Ce qu'on porte pour ce sport. */
  outfit: Record<string, string | undefined>;
  /** Le personnage (homme, femme), commun aux deux sports. */
  figure: Figure;
  /** Le premier niveau qui attend un choix, ses pièces, et combien de niveaux attendent. */
  pending: { count: number; level: number; offer: Piece[] } | undefined;
  challenges: ChallengeState[];
  /** Le maillot de record qu'on détient, proposé parmi les maillots du vélo. */
  record?: JerseyKind;
  /** Les gouttes qu'il reste à dépenser. */
  balance: number;
  /** Les pièces à vendre pas encore achetées. */
  shop: Piece[];
}

/** Pièces montrées à la fois pour un emplacement : au-delà, des pages. */
export const CLOSET_PER_PAGE = 6;

/** Les pièces d'un emplacement dans l'ordre du vestiaire : l'origine (`undefined`), le maillot du record qu'on détient, celles qu'on possède, puis celles à vendre. */
export const slotPieces = (owned: readonly Piece[], slot: Slot, record?: JerseyKind, shop: readonly Piece[] = []): (Piece | undefined)[] => [
  undefined,
  ...(record && slot === 'jersey' ? [recordCard(record)] : []),
  ...owned.filter((p) => p.slot === slot),
  ...shop.filter((p) => p.slot === slot),
];

/** Une case de la grille : une pièce (`undefined` : l'origine), la case qui ouvre les casques de chrono, ou le retour. */
export type SlotCell = { kind: 'piece'; piece: Piece | undefined } | { kind: 'group'; members: Piece[] } | { kind: 'back' };

const isChrono = (p: Piece | undefined): p is Piece => !!p?.shape?.helmetModel && CHRONO_HELMETS.includes(p.shape.helmetModel);

/**
 * Les cases d'un emplacement. Les casques de chrono tiennent en une seule case, à la place du premier ; `opened` les
 * montre seuls, après un retour.
 */
export function slotCells(owned: readonly Piece[], slot: Slot, opened: boolean, record?: JerseyKind, shop: readonly Piece[] = []): SlotCell[] {
  const pieces = slotPieces(owned, slot, record, shop);
  const members = pieces.filter(isChrono);
  if (opened && members.length) return [{ kind: 'back' }, ...members.map((piece): SlotCell => ({ kind: 'piece', piece }))];
  return pieces.flatMap((piece): SlotCell[] => {
    if (!isChrono(piece)) return [{ kind: 'piece', piece }];
    return piece === members[0] ? [{ kind: 'group', members }] : [];
  });
}

export const pageCount = (owned: readonly Piece[], slot: Slot, record?: JerseyKind, shop?: readonly Piece[], opened = false): number => Math.ceil(slotCells(owned, slot, opened, record, shop).length / CLOSET_PER_PAGE);
