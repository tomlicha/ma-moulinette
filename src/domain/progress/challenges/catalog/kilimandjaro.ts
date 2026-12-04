import { climbTotal } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'Kilimandjaro',
  family: 'mountain',
  rarity: 'rare',
  order: 3,
  riddle: 'De la neige au-dessus de la savane.',
  hint: 'Chaque mètre grimpé t’en rapproche.',
  condition: 'Monter 5 895 m de dénivelé depuis ses débuts.',
  target: 5895,
  reward: 'verres-ambres',
  counter: climbTotal,
} satisfies ChallengeDef;
