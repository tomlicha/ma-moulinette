/** Ce que l'image du garage donne à entendre. */
export interface GarageHeard {
  /** Part levée de la porte : 0 fermée, 1 ouverte. */
  lift: number;
  /** Force du pas posé à cet instant, de 0 (aucun) à 1. */
  footfall: number;
  /** Où est le personnage, en m : 0 au milieu de la pièce, vers la droite de l'image. */
  x: number;
  /** Il décroche le vélo de son support. */
  unhooking: boolean;
  /** Part de la caméra déjà partie avec lui vers la route, de 0 à 1. */
  leaving: number;
}

export type GarageSound = 'step' | 'thud' | 'unhook';

/** Un bruit bref ; `pan` : de quel côté (−1 à gauche, 1 à droite). */
export interface GarageHit {
  sound: GarageSound;
  level: number;
  pan: number;
}

export interface GarageMix {
  /** Le rideau qui défile, de 0 à 1. */
  roll: number;
  hits: readonly GarageHit[];
  /** Part du dehors qui entre dans la pièce, de 0 (porte baissée) à 1 (dehors). */
  outside: number;
}

export const NO_GARAGE: GarageMix = { roll: 0, hits: [], outside: 0 };

/** Demi-largeur de la pièce, en m, et ce qu'un bruit au bord penche de son côté. */
const HALF_ROOM_M = 3;
const SIDE = 0.6;
/** La porte est à droite de la pièce (`SPOTS.exit`). */
const DOOR_PAN = 0.35;
/** De l'intérieur, le dehors ne s'entend qu'à moitié ; il prend sa place en sortant. */
const INDOORS = 0.45;
/** En haut, le rideau s'arrête plus doucement qu'au sol. */
const TOP_STOP = 0.35;

/**
 * Ce qu'on entend du garage, image après image. Une seule responsabilité : reconnaître, dans ce que l'image montre, les
 * moments qui font du bruit (la porte bouge, touche le sol ou s'arrête en haut ; un pied se pose ; le vélo se décroche).
 */
export class GarageEar {
  private lift: number | undefined;
  private unhooking = false;

  hear(h: GarageHeard): GarageMix {
    // La première image montre la porte où elle est : rien n'a bougé.
    const moved = this.lift !== undefined && h.lift !== this.lift;
    const stopped = moved && (h.lift === 0 || h.lift === 1);
    const hits: GarageHit[] = [];
    const pan = Math.min(1, Math.max(-1, h.x / HALF_ROOM_M)) * SIDE;
    if (stopped) hits.push({ sound: 'thud', level: h.lift === 0 ? 1 : TOP_STOP, pan: DOOR_PAN });
    if (h.footfall > 0) hits.push({ sound: 'step', level: h.footfall, pan });
    if (h.unhooking && !this.unhooking) hits.push({ sound: 'unhook', level: 1, pan });
    this.lift = h.lift;
    this.unhooking = h.unhooking;
    return { roll: moved && !stopped ? 1 : 0, hits, outside: h.lift * (INDOORS + (1 - INDOORS) * h.leaving) };
  }
}
