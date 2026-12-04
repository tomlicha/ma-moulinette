import { climbTotal } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'Olympus Mons',
  family: 'mountain',
  rarity: 'legendary',
  order: 5,
  riddle: 'Le plus haut sommet n’est pas sur cette planète.',
  hint: 'Chaque mètre grimpé t’en rapproche.',
  condition: 'Monter 21 900 m de dénivelé depuis ses débuts.',
  target: 21900,
  reward: 'cadre-mars',
  counter: climbTotal,
} satisfies ChallengeDef;
