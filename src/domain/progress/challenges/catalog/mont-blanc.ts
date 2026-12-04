import { climbTotal } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'Mont Blanc',
  family: 'mountain',
  rarity: 'rare',
  order: 2,
  riddle: 'Le toit des Alpes.',
  hint: 'Chaque mètre grimpé t’en rapproche.',
  condition: 'Monter 4 806 m de dénivelé depuis ses débuts.',
  target: 4806,
  reward: 'chaussures-neige',
  counter: climbTotal,
} satisfies ChallengeDef;
