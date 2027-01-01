import { tr } from '../../../../shared/i18n/tr';
import { climbTotal } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'Everest',
  family: 'mountain',
  rarity: 'legendary',
  order: 4,
  riddle: tr('Plus haut, il n’y a que le ciel.'),
  hint: tr('Chaque mètre grimpé t’en rapproche.'),
  condition: tr('Monter 8 848 m de dénivelé depuis ses débuts.'),
  target: 8848,
  reward: 'casque-blanc-or',
  counter: climbTotal,
} satisfies ChallengeDef;
