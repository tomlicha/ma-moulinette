import { once } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'Bissextile',
  family: 'calendar',
  rarity: 'legendary',
  order: 5,
  riddle: 'Un jour qui se fait rare.',
  condition: 'Rouler un 29 février.',
  target: 1,
  reward: 'cadre-or',
  counter: () => once((s) => s.ride.day.endsWith('-02-29')),
} satisfies ChallengeDef;
