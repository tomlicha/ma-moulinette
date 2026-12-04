/**
 * La forme du vestiaire gardé et échangé avec le compte. Sans le catalogue des pièces, pour que la synchronisation, chargée
 * au lancement, ne le paie pas : une pièce inconnue est gardée telle quelle et simplement pas montrée.
 */
export interface Wardrobe {
  /** La pièce prise à chaque niveau, par niveau. */
  choices: Record<number, string>;
  /** Ce qu'on porte, par emplacement ; un emplacement vide garde la tenue d'origine. */
  outfit: Record<string, string | undefined>;
}

export const EMPTY_WARDROBE: Wardrobe = { choices: {}, outfit: {} };

const ID = /^[a-z0-9-]{1,48}$/;
const MAX_LEVEL = 500;
const MAX_SLOTS = 32;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);

export function checkWardrobe(raw: unknown): Wardrobe | undefined {
  if (!isObject(raw) || !isObject(raw.choices) || !isObject(raw.outfit)) return undefined;
  const choices = Object.entries(raw.choices);
  const outfit = Object.entries(raw.outfit);
  if (outfit.length > MAX_SLOTS) return undefined;
  if (!choices.every(([level, id]) => /^\d{1,3}$/.test(level) && Number(level) <= MAX_LEVEL && isId(id))) return undefined;
  if (!outfit.every(([slot, id]) => isId(slot) && isId(id))) return undefined;
  return { choices: Object.fromEntries(choices) as Wardrobe['choices'], outfit: Object.fromEntries(outfit) as Wardrobe['outfit'] };
}

/**
 * Deux vestiaires d'un même compte : les choix de niveau s'additionnent (rien ne se perd), `winner` l'emporte pour un niveau
 * choisi des deux côtés et pour la tenue.
 */
export function mergeWardrobes(winner: Wardrobe, other: Wardrobe): Wardrobe {
  return { choices: { ...other.choices, ...winner.choices }, outfit: { ...winner.outfit } };
}
