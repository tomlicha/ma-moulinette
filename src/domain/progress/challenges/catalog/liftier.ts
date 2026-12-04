import { timesRidden, total } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'Liftier',
  family: 'place',
  rarity: 'common',
  order: 3,
  riddle: 'Monter sans pédaler, ça s’apprend aussi.',
  hint: 'La nuit, une cabine attend près d’un lac.',
  condition: 'Prendre 10 fois l’ascenseur céleste.',
  target: 10,
  reward: 'casque-chrome',
  counter: () => total((s) => timesRidden(s.ride.roads, '>ascenseur')),
} satisfies ChallengeDef;
