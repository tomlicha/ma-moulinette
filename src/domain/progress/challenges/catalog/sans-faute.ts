import { tr } from '../../../../shared/i18n/tr';
import { once } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Sans faute'),
  family: 'training',
  rarity: 'rare',
  order: 1,
  riddle: tr('Rien à redire, du premier au dernier.'),
  condition: tr('Tenir tous les blocs d’une séance d’au moins cinq efforts.'),
  target: 1,
  reward: 'gants-dores',
  counter: () =>
    once(({ ride }) => ride.workouts.some((w) => w.completed && w.efforts !== undefined && w.efforts.total >= 5 && w.efforts.held === w.efforts.total)),
} satisfies ChallengeDef;
