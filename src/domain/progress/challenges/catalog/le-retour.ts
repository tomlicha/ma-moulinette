import { tr } from '../../../../shared/i18n/tr';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Le retour'),
  family: 'training',
  rarity: 'common',
  order: 2,
  riddle: tr('On t’avait gardé la place.'),
  condition: tr('Reprendre après trois semaines sans rouler.'),
  target: 1,
  reward: 'maillot-revoila',
  counter: () => {
    let lastDay: number | undefined;
    let back = 0;
    return ({ ride }) => {
      const day = Date.parse(`${ride.day}T00:00:00Z`) / 86_400_000;
      if (lastDay !== undefined && day - lastDay >= 21) back = 1;
      lastDay = day;
      return back;
    };
  },
} satisfies ChallengeDef;
