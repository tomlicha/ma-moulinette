/**
 * La difficulté d'une côte, telle que son panneau la montre : une couleur à reconnaître de loin et un à trois chevrons.
 * Jugée sur la pente arrondie, celle qui est écrite : deux panneaux « 7 % » ne diffèrent jamais. Le signe de la pente
 * ne compte pas : le panneau se dresse au pied de la côte, pour qui la monte, quel que soit le sens de la route.
 */

export type SteepnessTone = 'gentle' | 'steady' | 'steep' | 'wall';

export interface Steepness {
  tone: SteepnessTone;
  chevrons: 1 | 2 | 3;
}

export function steepness(gradePct: number): Steepness {
  const pct = Math.round(Math.abs(gradePct));
  const chevrons = pct < 5 ? 1 : pct < 8 ? 2 : 3;
  const tone = pct < 5 ? 'gentle' : pct < 7 ? 'steady' : pct < 9 ? 'steep' : 'wall';
  return { tone, chevrons };
}
