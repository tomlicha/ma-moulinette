import { tr } from '../../../../shared/i18n/tr';
import { once } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Lutin'),
  family: 'calendar',
  rarity: 'common',
  order: 2,
  riddle: tr('Ce jour-là, d’autres déballent leurs cadeaux.'),
  condition: tr('Rouler un 25 décembre.'),
  target: 1,
  reward: 'casque-noel',
  counter: () => once((s) => s.ride.day.endsWith('-12-25')),
} satisfies ChallengeDef;
