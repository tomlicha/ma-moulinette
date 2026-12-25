import type { Ground } from './ground';

/** Un son de lieu, un enregistrement chacun : les oiseaux, le vent dans les bois, la rumeur de la ville, l'eau d'une rive. */
export const PLACES = ['birds', 'woods', 'city', 'water'] as const;
export type Place = (typeof PLACES)[number];

/** Ce qui entoure le joueur, tel que l'image le montre ; les parts vont de 0 à 1. */
export interface Surroundings {
  trees: number;
  city: number;
  /** Présence de l'eau, 1 sur la rive ; `waterPan` : de quel côté (−1 à gauche, 1 à droite). */
  water: number;
  waterPan: number;
  /** Part de neige : l'eau gèle, les oiseaux se taisent. */
  winter: number;
  night: boolean;
}

export interface PlaceVoice {
  level: number;
  pan: number;
}

export type PlaceMix = Record<Place, PlaceVoice>;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v || 0));
/** Sols d'où l'on n'entend pas le pays : en cabine, dans le ciel, entre les tribunes du vélodrome. */
const APART: readonly Ground[] = ['cabin', 'sky', 'concrete'];
/** Part des oiseaux que la ville couvre. */
const CITY_HUSH = 0.7;
/** Le vent dans les bois passe derrière les oiseaux ; sans eux (la neige, la nuit), il a toute la place. */
const WOODS_BEHIND = 0.5;

/** Les mêmes lieux, entendus de plus loin (`share` de 0 à 1). */
export function fainter(mix: PlaceMix, share: number): PlaceMix {
  const out = {} as PlaceMix;
  for (const p of PLACES) out[p] = { level: mix[p].level * share, pan: mix[p].pan };
  return out;
}

/** Ce qu'on entend des lieux. Sans `around` (la vue 3D n'est pas encore là), rien. */
export function placeMix(around: Surroundings | undefined, ground: Ground): PlaceMix {
  const here = around && !APART.includes(ground) ? around : undefined;
  const trees = clamp01(here?.trees ?? 0);
  const city = clamp01(here?.city ?? 0);
  const thaw = 1 - clamp01(here?.winter ?? 0);
  const birds = here?.night ? 0 : trees * thaw * (1 - CITY_HUSH * city);
  return {
    birds: { level: birds, pan: 0 },
    woods: { level: Math.max(0, trees - WOODS_BEHIND * birds), pan: 0 },
    city: { level: city, pan: 0 },
    water: { level: clamp01(here?.water ?? 0) * thaw, pan: Math.min(1, Math.max(-1, here?.waterPan || 0)) },
  };
}
