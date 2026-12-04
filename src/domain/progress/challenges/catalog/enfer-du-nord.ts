import { timesRidden, total } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'L’Enfer du Nord',
  family: 'place',
  rarity: 'rare',
  order: 1,
  riddle: 'La brique récompense les patients.',
  hint: 'Tourne, tourne encore, sur la piste.',
  condition: 'Rouler 100 tours au vélodrome, toutes sorties confondues.',
  target: 100,
  reward: 'tenue-brique',
  counter: () => total((s) => timesRidden(s.ride.roads, '>velodrome-piste-2')),
} satisfies ChallengeDef;
