import { tr } from '../../../../shared/i18n/tr';
import { best, lapsOf } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Tournée du mont Royal'),
  family: 'place',
  rarity: 'rare',
  order: 5,
  riddle: tr('Les pros ne s’arrêtent pas au premier tour.'),
  condition: tr('Boucler 5 tours du GP de Montréal dans la même sortie.'),
  target: 5,
  reward: 'cadre-bleu-nuit',
  counter: ({ loops }) => {
    const loop = loops.find((l) => l.id === 'montreal');
    return best((s) => (loop ? lapsOf(s.ride.roads, loop) : 0));
  },
} satisfies ChallengeDef;
