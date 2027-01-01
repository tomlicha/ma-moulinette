import { tr } from '../../../../shared/i18n/tr';
import { total } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Tour du propriétaire'),
  family: 'place',
  rarity: 'rare',
  order: 6,
  riddle: tr('Connais-tu vraiment tout chez toi ?'),
  hint: tr('Chaque parcours bouclé compte une fois.'),
  condition: tr('Boucler les sept parcours.'),
  target: 7,
  reward: 'cadre-sept-couleurs',
  counter: () => total((s) => s.newLoops.length),
} satisfies ChallengeDef;
