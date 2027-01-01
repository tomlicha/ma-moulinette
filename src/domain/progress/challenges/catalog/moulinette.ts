import { tr } from '../../../../shared/i18n/tr';
import { best } from '../counters';
import type { ChallengeDef } from '../model';

export default {
  title: 'La Moulinette',
  family: 'style',
  rarity: 'rare',
  order: 1,
  riddle: tr('La maison porte ton nom si tes jambes le méritent.'),
  condition: tr('Tenir 5 minutes d’affilée au-dessus de 100 tours par minute.'),
  target: 300,
  reward: 'maillot-signature',
  counter: () => best((s) => s.ride.spinS),
} satisfies ChallengeDef;
