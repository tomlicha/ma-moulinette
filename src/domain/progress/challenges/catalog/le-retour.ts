import type { ChallengeDef } from '../model';

export default {
  title: 'Le retour',
  family: 'training',
  rarity: 'common',
  order: 2,
  riddle: 'On t’avait gardé la place.',
  condition: 'Reprendre après trois semaines sans rouler.',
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
