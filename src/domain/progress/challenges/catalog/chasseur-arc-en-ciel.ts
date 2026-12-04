import { lapsOf, total } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'Chasseur d’arc-en-ciel',
  family: 'place',
  rarity: 'rare',
  order: 4,
  riddle: 'Il y a un trésor au bout, dit-on.',
  hint: 'Le trésor est dans le ciel, la nuit.',
  condition: 'Rouler 5 fois la Route arc-en-ciel en entier.',
  target: 5,
  reward: 'verres-arc-en-ciel',
  counter: ({ loops }) => {
    const loop = loops.find((l) => l.id === 'arc-en-ciel');
    return total((s) => (loop ? lapsOf(s.ride.roads, loop) : 0));
  },
} satisfies ChallengeDef;
