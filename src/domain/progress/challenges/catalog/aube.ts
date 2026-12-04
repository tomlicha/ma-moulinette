import { once } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'L’aube',
  family: 'calendar',
  rarity: 'common',
  order: 1,
  riddle: 'La route appartient à qui se lève.',
  condition: 'Partir avant 6 h du matin.',
  target: 1,
  reward: 'selle-aurore',
  counter: () => once((s) => s.ride.startMinute < 360),
} satisfies ChallengeDef;
