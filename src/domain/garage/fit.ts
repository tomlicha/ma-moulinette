import type { Slot } from '../progress/wardrobe/pieces';

/**
 * Le geste du personnage quand il essaie une pièce au vestiaire (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) :
 * il tire sur le bas du maillot, porte la main au casque, ajuste ses lunettes, regarde ses pieds, se frotte les mains.
 * Les pièces du vélo n'en ont pas : c'est le vélo qu'on regarde.
 */
export type FitGesture = 'torso' | 'head' | 'eyes' | 'feet' | 'hands';

/** Durée d'un geste d'essai, en s. */
export const FIT_S = 0.9;

const GESTURE: Record<Slot, FitGesture | null> = {
  jersey: 'torso',
  shorts: 'torso',
  helmet: 'head',
  helmetmodel: 'head',
  leather: 'head',
  glasses: 'eyes',
  lens: 'eyes',
  shoe: 'feet',
  sock: 'feet',
  glove: 'hands',
  bike: null,
  frame: null,
  tape: null,
  saddle: null,
  tyre: null,
  wheels: null,
  frontwheel: null,
  wheel: null,
  frontbottle: null,
  rearbottle: null,
};

export const fitGestureOf = (slot: Slot): FitGesture | null => GESTURE[slot];
