import { tr } from '../../../../shared/i18n/tr';
import { once } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'π',
  family: 'style',
  rarity: 'rare',
  order: 3,
  riddle: tr('Un nombre sans fin, une sortie qui en a une.'),
  condition: tr('Arrêter une sortie entre 31,40 et 31,42 km.'),
  target: 1,
  atEnd: true,
  reward: 'maillot-pi',
  counter: () => once(({ ride }) => ride.distanceM >= 31_400 && ride.distanceM <= 31_420),
} satisfies ChallengeDef;
