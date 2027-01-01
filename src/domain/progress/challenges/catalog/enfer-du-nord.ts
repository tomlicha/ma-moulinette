import { tr } from '../../../../shared/i18n/tr';
import { timesRidden, total } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('L’Enfer du Nord'),
  family: 'place',
  rarity: 'rare',
  order: 1,
  riddle: tr('La brique récompense les patients.'),
  hint: tr('Tourne, tourne encore, sur la piste.'),
  condition: tr('Rouler 100 tours au vélodrome, toutes sorties confondues.'),
  target: 100,
  reward: 'tenue-brique',
  counter: () => total((s) => timesRidden(s.ride.roads, '>velodrome-piste-2')),
} satisfies ChallengeDef;
