import { tr } from '../../../../shared/i18n/tr';
import { best } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Plein vent'),
  family: 'style',
  rarity: 'common',
  order: 2,
  riddle: tr('Ce qui monte finit par redescendre, vite.'),
  condition: tr('Atteindre 60 km/h.'),
  target: 60,
  reward: 'casque-profile',
  counter: () => best((s) => s.ride.maxSpeedKmh),
} satisfies ChallengeDef;
