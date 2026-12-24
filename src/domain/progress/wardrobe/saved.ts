/**
 * La forme du vestiaire gardé et échangé avec le compte. Sans le catalogue des pièces, pour que la synchronisation, chargée
 * au lancement, ne le paie pas : une pièce inconnue est gardée telle quelle et simplement pas montrée.
 */
import { isFigure, type Figure } from '../../../shared/figure';
// Le type seul : un import de valeur ferait entrer le catalogue dans le lancement.
import type { WardrobeSport } from './pieces';

export interface Wardrobe {
  /** La pièce prise à chaque niveau, par niveau. */
  choices: Record<number, string>;
  /** Ce qu'on porte, par emplacement ; un emplacement vide garde la tenue d'origine. */
  outfit: Record<string, string | undefined>;
  /** Ce qu'on porte en course à pied. Absente tant qu'on n'y a rien mis : le coureur garde ses couleurs d'origine. */
  runOutfit?: Record<string, string | undefined>;
  /** Le personnage choisi. Absent tant qu'on n'a rien choisi : le cycliste d'origine est dessiné. */
  figure?: Figure;
}

export const EMPTY_WARDROBE: Wardrobe = { choices: {}, outfit: {} };

export type LookSport = WardrobeSport;

/** L'allure qu'un coureur annonce à la salle : son sport et les pièces de la tenue de ce sport. */
export interface Look {
  sport: LookSport;
  outfit: Wardrobe['outfit'];
}

/** L'allure d'un coureur qui n'a rien annoncé : à vélo, sans pièce. */
export const DEFAULT_LOOK: Look = { sport: 'bike', outfit: {} };
/**
 * Bornes d'une allure, emplacements et longueur des noms : avec elles, la pièce jointe d'une connexion de la salle tient sous
 * ses 2048 octets. Une tenue pleine doit passer, sinon les autres ne verraient rien (`saved.test.ts`).
 */
export const MAX_LOOK_SLOTS = 24;
const LOOK_ID = /^[a-z0-9-]{1,32}$/;

const ID = /^[a-z0-9-]{1,48}$/;
const MAX_LEVEL = 500;
const MAX_SLOTS = 32;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);

/** Une tenue bien formée (emplacement et pièce reconnaissables, pas plus de `max`), ou `undefined`. */
function checkOutfit(raw: unknown, max = MAX_SLOTS, id = ID): Wardrobe['outfit'] | undefined {
  if (!isObject(raw)) return undefined;
  const slots = Object.entries(raw);
  return slots.length <= max && slots.every(([slot, piece]) => id.test(slot) && typeof piece === 'string' && id.test(piece)) ? (raw as Wardrobe['outfit']) : undefined;
}

export function checkWardrobe(raw: unknown): Wardrobe | undefined {
  if (!isObject(raw) || !isObject(raw.choices)) return undefined;
  const choices = Object.entries(raw.choices);
  const outfit = checkOutfit(raw.outfit);
  const runOutfit = checkOutfit(raw.runOutfit ?? {});
  if (!outfit || !runOutfit) return undefined;
  if (raw.figure !== undefined && !isFigure(raw.figure)) return undefined;
  if (!choices.every(([level, id]) => /^\d{1,3}$/.test(level) && Number(level) <= MAX_LEVEL && isId(id))) return undefined;
  return {
    choices: Object.fromEntries(choices) as Wardrobe['choices'],
    outfit,
    ...(raw.runOutfit ? { runOutfit } : {}),
    ...(raw.figure !== undefined ? { figure: raw.figure } : {}),
  };
}

/** Une allure bien formée, sans rien d'autre que ses deux champs, ou `undefined`. */
export function checkLook(raw: unknown): Look | undefined {
  if (!isObject(raw) || (raw.sport !== 'bike' && raw.sport !== 'run')) return undefined;
  const outfit = checkOutfit(raw.outfit, MAX_LOOK_SLOTS, LOOK_ID);
  return outfit && { sport: raw.sport, outfit };
}

/** L'allure à annoncer pour ce sport. À pied sans tenue de course : les couleurs d'origine, pas la tenue du vélo. */
export const lookOf = (wardrobe: Wardrobe, sport: LookSport): Look => ({ sport, outfit: sport === 'run' ? (wardrobe.runOutfit ?? {}) : wardrobe.outfit });

/**
 * Deux vestiaires d'un même compte : les choix de niveau s'additionnent (rien ne se perd), `winner` l'emporte pour un niveau
 * choisi des deux côtés, pour chaque tenue et pour le personnage ; un gagnant sans tenue de course ou sans personnage
 * (appareil d'avant) garde ceux de l'autre.
 */
export function mergeWardrobes(winner: Wardrobe, other: Wardrobe): Wardrobe {
  const runOutfit = winner.runOutfit ?? other.runOutfit;
  // Un appareil d'avant le personnage ne l'écrit pas : son vestiaire, même plus récent, ne l'efface pas.
  const figure = winner.figure ?? other.figure;
  return { choices: { ...other.choices, ...winner.choices }, outfit: { ...winner.outfit }, ...(runOutfit && { runOutfit }), ...(figure && { figure }) };
}

/** Le personnage dessiné : celui choisi, sinon le cycliste d'origine. */
export const figureOf = (wardrobe: Wardrobe): Figure => wardrobe.figure ?? 'm';

/** Le vestiaire avec un autre personnage ; tenues et choix de niveau ne changent pas. */
export const withFigure = (wardrobe: Wardrobe, figure: Figure): Wardrobe => ({ ...wardrobe, figure });
