import { tr } from '../../../../shared/i18n/tr';
import { once } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Réveillon'),
  family: 'calendar',
  rarity: 'common',
  order: 3,
  riddle: tr('Finir l’année comme on veut commencer la suivante.'),
  condition: tr('Rouler un 31 décembre.'),
  target: 1,
  reward: 'tenue-pailletee',
  counter: () => once((s) => s.ride.day.endsWith('-12-31')),
} satisfies ChallengeDef;
