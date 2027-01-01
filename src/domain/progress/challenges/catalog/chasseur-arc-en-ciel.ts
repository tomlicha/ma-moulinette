import { tr } from '../../../../shared/i18n/tr';
import { lapsOf, total } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Chasseur d’arc-en-ciel'),
  family: 'place',
  rarity: 'rare',
  order: 4,
  riddle: tr('Il y a un trésor au bout, dit-on.'),
  hint: tr('Le trésor est dans le ciel, la nuit.'),
  condition: tr('Rouler 5 fois la Route arc-en-ciel en entier.'),
  target: 5,
  reward: 'verres-arc-en-ciel',
  counter: ({ loops }) => {
    const loop = loops.find((l) => l.id === 'arc-en-ciel');
    return total((s) => (loop ? lapsOf(s.ride.roads, loop) : 0));
  },
} satisfies ChallengeDef;
