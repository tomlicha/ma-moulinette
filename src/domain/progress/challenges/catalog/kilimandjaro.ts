import { tr } from '../../../../shared/i18n/tr';
import { climbTotal } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Kilimandjaro'),
  family: 'mountain',
  rarity: 'rare',
  order: 3,
  riddle: tr('De la neige au-dessus de la savane.'),
  hint: tr('Chaque mètre grimpé t’en rapproche.'),
  condition: tr('Monter 5 895 m de dénivelé depuis ses débuts.'),
  target: 5895,
  reward: 'verres-ambres',
  counter: climbTotal,
} satisfies ChallengeDef;
