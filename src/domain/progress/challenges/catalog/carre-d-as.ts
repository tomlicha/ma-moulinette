import { tr } from '../../../../shared/i18n/tr';
import { SCORE } from '../../score';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Carré d’as'),
  family: 'training',
  rarity: 'legendary',
  order: 3,
  riddle: tr('Quatre cartes, un seul mois.'),
  condition: tr('Battre ses records de 5 s, 1, 5 et 20 minutes dans le même mois.'),
  target: 4,
  reward: 'casque-noir-or',
  counter: () => {
    const months = new Map<string, Set<string>>();
    let top = 0;
    return ({ ride, rank, records }) => {
      // Comme pour les points : avant la quatrième sortie, tout serait un record.
      if (rank < SCORE.recordsFromRide) return top;
      const month = ride.day.slice(0, 7);
      const windows = months.get(month) ?? new Set<string>();
      months.set(month, windows);
      for (const r of records) windows.add(r.window);
      return (top = Math.max(top, windows.size));
    };
  },
} satisfies ChallengeDef;
