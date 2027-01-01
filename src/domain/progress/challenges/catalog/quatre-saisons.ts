import { tr } from '../../../../shared/i18n/tr';
import type { ChallengeDef } from '../model';

export default {
  title: tr('Quatre saisons'),
  family: 'calendar',
  rarity: 'rare',
  order: 4,
  riddle: tr('Vivaldi aurait roulé toute l’année.'),
  condition: tr('Rouler à chaque saison d’une même année.'),
  target: 4,
  reward: 'cadre-automne',
  counter: () => {
    const years = new Map<string, Set<number>>();
    let top = 0;
    return ({ ride }) => {
      const year = ride.day.slice(0, 4);
      const seasons = years.get(year) ?? new Set<number>();
      years.set(year, seasons);
      // Décembre, janvier, février : l'hiver ; puis de trois mois en trois mois.
      seasons.add(Math.floor((Number(ride.day.slice(5, 7)) % 12) / 3));
      return (top = Math.max(top, seasons.size));
    };
  },
} satisfies ChallengeDef;
