import { tr } from '../../../../shared/i18n/tr';
import { once } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Bissextile'),
  family: 'calendar',
  rarity: 'legendary',
  order: 5,
  riddle: tr('Un jour qui se fait rare.'),
  condition: tr('Rouler un 29 février.'),
  target: 1,
  reward: 'cadre-or',
  counter: () => once((s) => s.ride.day.endsWith('-02-29')),
} satisfies ChallengeDef;
