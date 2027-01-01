import { tr, trn } from '../../shared/i18n/tr';
import type { Stage } from '../../domain/progress/climb';
import { number } from './progress-text';

/** Les mots de la montée (docs/design/progression.md). */

export const STAGE_NAME: Record<Stage, string> = { plain: tr('La plaine'), cols: tr('Les cols'), clouds: tr('Au-dessus des nuages') };
export const STAGE_SHORT: Record<Stage, string> = { plain: tr('Plaine'), cols: tr('Cols'), clouds: tr('Nuages') };

export const WEEK_DAYS = [tr('Lundi'), tr('Mardi'), tr('Mercredi'), tr('Jeudi'), tr('Vendredi'), tr('Samedi'), tr('Dimanche')];

export const pointsLeft = (left: number) => trn(left, '{n} point', '{n} points', { n: number(left) });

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
    ? { title: tr('À toi de choisir !'), lead: tr('La pièce du niveau {level} : elle reste à toi, les deux autres reviendront.', { level }), cta: (picked) => tr('Prendre : {picked}', { picked }) }
    : { title: tr('Au niveau {level}', { level }), lead: tr('Encore {left}, et tu en choisis une.', { left: pointsLeft(left) }), cta: () => tr('Reprendre la montée') };
}
