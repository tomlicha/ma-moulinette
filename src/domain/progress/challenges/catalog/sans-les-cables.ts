import { once } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'Sans les câbles',
  family: 'place',
  rarity: 'rare',
  order: 2,
  riddle: 'Là-haut, certains refusent de se laisser porter.',
  condition: 'Monter l’Alpe d’Huez puis la redescendre à vélo, dans la même sortie.',
  target: 1,
  reward: 'chaussettes-edelweiss',
  counter: () =>
    once(({ ride }) => {
      const up = ride.roads.indexOf('>alpe-d211');
      return up >= 0 && ride.roads.indexOf('<alpe-d211', up) > up;
    }),
} satisfies ChallengeDef;
