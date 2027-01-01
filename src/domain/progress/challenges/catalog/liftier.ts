import { tr } from '../../../../shared/i18n/tr';
import { timesRidden, total } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Liftier'),
  family: 'place',
  rarity: 'common',
  order: 3,
  riddle: tr('Monter sans pédaler, ça s’apprend aussi.'),
  hint: tr('La nuit, une cabine attend près d’un lac.'),
  condition: tr('Prendre 10 fois l’ascenseur céleste.'),
  target: 10,
  reward: 'casque-chrome',
  counter: () => total((s) => timesRidden(s.ride.roads, '>ascenseur')),
} satisfies ChallengeDef;
