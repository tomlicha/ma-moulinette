import { tr } from '../../../../shared/i18n/tr';
import { once } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('L’aube'),
  family: 'calendar',
  rarity: 'common',
  order: 1,
  riddle: tr('La route appartient à qui se lève.'),
  condition: tr('Partir avant 6 h du matin.'),
  target: 1,
  reward: 'selle-aurore',
  counter: () => once((s) => s.ride.startMinute < 360),
} satisfies ChallengeDef;
