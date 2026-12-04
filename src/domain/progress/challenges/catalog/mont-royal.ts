import { climbTotal } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'Mont Royal',
  family: 'mountain',
  rarity: 'common',
  order: 1,
  riddle: 'Une montagne au milieu d’une île.',
  hint: 'Chaque mètre grimpé t’en rapproche.',
  condition: 'Monter 233 m de dénivelé depuis ses débuts.',
  target: 233,
  reward: 'chaussettes-erable',
  counter: climbTotal,
} satisfies ChallengeDef;
