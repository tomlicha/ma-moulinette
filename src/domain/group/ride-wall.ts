/**
 * Le mur des sorties du garage (docs/superpowers/specs/2026-12-30-sorties-au-mur-design.md) : lesquelles y sont, par page
 * de trois, et laquelle est choisie. Sans DOM.
 */

/** Ce qu'il faut savoir d'un rendez-vous pour l'accrocher. */
export interface Hung {
  startAt: number;
  durationS: number;
}

/** Trois affiches de sorties au mur ; la quatrième place est à « Proposer une sortie ». */
export const WALL_SLOTS = 3;

/** Toutes les sorties pas finies (annulées comprises, leur affiche le dit), par heure de départ. */
export function wallRides<E extends Hung>(events: readonly E[], now: number): E[] {
  return events.filter((e) => e.startAt + e.durationS * 1000 >= now).sort((a, b) => a.startAt - b.startAt);
}

/** La sortie choisie : celle qu'on a touchée tant qu'elle est là, sinon celle de l'enseigne, sinon la première. */
export function wallSelection(ids: readonly string[], picked: string | undefined, sign: string | undefined): string | undefined {
  return [picked, sign].find((id) => id !== undefined && ids.includes(id)) ?? ids[0];
}

const pageStart = (rides: readonly { id: string }[], selected: string | undefined): number => {
  const i = Math.max(0, rides.findIndex((r) => r.id === selected));
  return i - (i % WALL_SLOTS);
};

/** La page de la sortie choisie, et s'il y en a avant et après. */
export function wallPage<E extends { id: string }>(rides: readonly E[], selected: string | undefined): { rides: E[]; hasPrev: boolean; hasNext: boolean } {
  const from = pageStart(rides, selected);
  return { rides: rides.slice(from, from + WALL_SLOTS), hasPrev: from > 0, hasNext: from + WALL_SLOTS < rides.length };
}

/** La première sortie de la page voisine ; `undefined` s'il n'y en a pas de ce côté. */
export function wallStep(rides: readonly { id: string }[], selected: string | undefined, dir: -1 | 1): string | undefined {
  return rides[pageStart(rides, selected) + dir * WALL_SLOTS]?.id;
}
