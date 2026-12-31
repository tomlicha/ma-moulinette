/**
 * La forme du vestiaire gardé et échangé avec le compte. Sans le catalogue des pièces, pour que la synchronisation, chargée
 * au lancement, ne le paie pas : une pièce inconnue est gardée telle quelle et simplement pas montrée.
 */
import { isFigure, type Figure } from '../../../shared/figure';

export interface Wardrobe {
  /** La pièce prise à chaque niveau, par niveau. */
  choices: Record<number, string>;
  /** Ce qu'on porte, par emplacement ; un emplacement vide garde la tenue d'origine. */
  outfit: Record<string, string | undefined>;
  /** Ce qu'on porte en course à pied. Absente tant qu'on n'y a rien mis : le coureur garde ses couleurs d'origine. */
  runOutfit?: Record<string, string | undefined>;
  /** Le personnage choisi. Absent tant qu'on n'a rien choisi : le cycliste d'origine est dessiné. */
  figure?: Figure;
  /** Ce qu'on a acheté à la boutique : le prix payé, en gouttes, par pièce. Absent tant qu'on n'a rien acheté. */
  bought?: Record<string, number>;
}

/** Porter son maillot de record : la clé de la tenue du vélo qui le dit, lue aussi chez les autres. */
export const RECORD_CHOICE = 'record-choice';

/** Le vestiaire le temps d'un segment dont on détient le record : son maillot est sur la tenue du vélo, sans être retenu. */
export function wearingOnSegment(wardrobe: Wardrobe, segment: 'polka' | 'green' | undefined): Wardrobe {
  return segment ? { ...wardrobe, outfit: { ...wardrobe.outfit, [RECORD_CHOICE]: segment } } : wardrobe;
}

export const EMPTY_WARDROBE: Wardrobe = { choices: {}, outfit: {} };

const ID = /^[a-z0-9-]{1,48}$/;
const MAX_LEVEL = 500;
const MAX_SLOTS = 32;
const MAX_BOUGHT = 64;
const MAX_PRICE = 1_000_000;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);

/** Une tenue bien formée (emplacement et pièce reconnaissables, pas plus de `MAX_SLOTS`), ou `undefined`. */
function checkOutfit(raw: unknown): Wardrobe['outfit'] | undefined {
  if (!isObject(raw)) return undefined;
  const slots = Object.entries(raw);
  return slots.length <= MAX_SLOTS && slots.every(([slot, id]) => isId(slot) && isId(id)) ? (raw as Wardrobe['outfit']) : undefined;
}

/** Des achats bien formés : une pièce reconnaissable et un prix entier, pas plus de `MAX_BOUGHT`. */
function checkBought(raw: unknown): boolean {
  if (!isObject(raw)) return false;
  const bought = Object.entries(raw);
  return bought.length <= MAX_BOUGHT && bought.every(([id, price]) => isId(id) && typeof price === 'number' && Number.isInteger(price) && price >= 0 && price <= MAX_PRICE);
}

export function checkWardrobe(raw: unknown): Wardrobe | undefined {
  if (!isObject(raw) || !isObject(raw.choices)) return undefined;
  const choices = Object.entries(raw.choices);
  const outfit = checkOutfit(raw.outfit);
  const runOutfit = checkOutfit(raw.runOutfit ?? {});
  if (!outfit || !runOutfit) return undefined;
  if (raw.figure !== undefined && !isFigure(raw.figure)) return undefined;
  if (raw.bought !== undefined && !checkBought(raw.bought)) return undefined;
  if (!choices.every(([level, id]) => /^\d{1,3}$/.test(level) && Number(level) <= MAX_LEVEL && isId(id))) return undefined;
  return {
    choices: Object.fromEntries(choices) as Wardrobe['choices'],
    outfit,
    ...(raw.runOutfit ? { runOutfit } : {}),
    ...(raw.figure !== undefined ? { figure: raw.figure } : {}),
    ...(raw.bought !== undefined ? { bought: raw.bought as Record<string, number> } : {}),
  };
}

/**
 * Deux vestiaires d'un même compte : les choix de niveau s'additionnent (rien ne se perd), `winner` l'emporte pour un niveau
 * choisi des deux côtés, pour chaque tenue et pour le personnage ; un gagnant sans tenue de course ou sans personnage
 * (appareil d'avant) garde ceux de l'autre. Les achats s'additionnent aussi : deux appareils hors ligne gardent les deux.
 */
export function mergeWardrobes(winner: Wardrobe, other: Wardrobe): Wardrobe {
  const runOutfit = winner.runOutfit ?? other.runOutfit;
  // Un appareil d'avant le personnage ne l'écrit pas : son vestiaire, même plus récent, ne l'efface pas.
  const figure = winner.figure ?? other.figure;
  const bought = winner.bought || other.bought ? { ...other.bought, ...winner.bought } : undefined;
  return { choices: { ...other.choices, ...winner.choices }, outfit: { ...winner.outfit }, ...(runOutfit && { runOutfit }), ...(figure && { figure }), ...(bought && { bought }) };
}

/** `a` connaît un choix de niveau ou un achat que `b` ignore. */
export function addsTo(a: Wardrobe, b: Wardrobe): boolean {
  const extra = (mine: object | undefined, theirs: object | undefined) => Object.keys(mine ?? {}).some((k) => !Object.hasOwn(theirs ?? {}, k));
  return extra(a.choices, b.choices) || extra(a.bought, b.bought);
}

/** Le personnage dessiné : celui choisi, sinon le cycliste d'origine. */
export const figureOf = (wardrobe: Wardrobe): Figure => wardrobe.figure ?? 'm';

/** Le vestiaire avec un autre personnage ; tenues et choix de niveau ne changent pas. */
export const withFigure = (wardrobe: Wardrobe, figure: Figure): Wardrobe => ({ ...wardrobe, figure });
