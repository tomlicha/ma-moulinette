import { total } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'Tour du propriétaire',
  family: 'place',
  rarity: 'rare',
  order: 6,
  riddle: 'Connais-tu vraiment tout chez toi ?',
  hint: 'Chaque parcours bouclé compte une fois.',
  condition: 'Boucler les sept parcours.',
  target: 7,
  reward: 'cadre-sept-couleurs',
  counter: () => total((s) => s.newLoops.length),
} satisfies ChallengeDef;
