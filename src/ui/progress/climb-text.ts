import type { Stage } from '../../domain/progress/climb';
import { number } from './progress-text';

/** Les mots de la montée (docs/design/progression.md). */

export const STAGE_NAME: Record<Stage, string> = { plain: 'La plaine', cols: 'Les cols', clouds: 'Au-dessus des nuages' };
export const STAGE_SHORT: Record<Stage, string> = { plain: 'Plaine', cols: 'Cols', clouds: 'Nuages' };

export const WEEK_DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

export const pointsLeft = (left: number) => `${number(left)} ${left > 1 ? 'points' : 'point'}`;

/** La hauteur d'un jour dans le graphe de la semaine, de 0 à 1 : la plus haute journée emplit la case. */
export function dayHeights(days: readonly number[]): number[] {
  const top = Math.max(100, ...days);
  return days.map((points) => points / top);
}

export interface RewardWords {
  title: string;
  lead: string;
  /** Le bouton du bas ; `picked` : la pièce touchée, quand on choisit. */
  cta: (picked: string) => string;
}

/** Les mots de l'écran des trois pièces : on en choisit une, ou on regarde celles du niveau qui vient. */
export function rewardWords(choosing: boolean, level: number, left: number): RewardWords {
  return choosing
    ? { title: 'À toi de choisir !', lead: `La pièce du niveau ${level} : elle reste à toi, les deux autres reviendront.`, cta: (picked) => `Prendre : ${picked}` }
    : { title: `Au niveau ${level}`, lead: `Encore ${pointsLeft(left)}, et tu en choisis une.`, cta: () => 'Reprendre la montée' };
}
