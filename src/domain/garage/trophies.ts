/**
 * L'étagère à trophées du garage (docs/design/accueil-garage.md) : ce que les défis réussis y posent. Un défi
 * légendaire donne une coupe dorée, un rare une coupe argentée, un ordinaire une médaille ; l'étagère porte au plus trois
 * coupes et cinq médailles, les plus rares d'abord. Sans écran : se teste seul.
 */

import type { ChallengeState } from '../progress/challenges/challenges';

export interface Shelf {
  gold: number;
  silver: number;
  medals: number;
  /** Défis réussis, et défis en tout. */
  done: number;
  total: number;
}

const CUPS = 3;
const MEDALS = 5;

export function shelfOf(states: readonly ChallengeState[]): Shelf {
  const done = states.filter((s) => s.done);
  const of = (rarity: ChallengeState['challenge']['rarity']) => done.filter((s) => s.challenge.rarity === rarity).length;
  const gold = Math.min(CUPS, of('legendary'));
  return { gold, silver: Math.min(CUPS - gold, of('rare')), medals: Math.min(MEDALS, of('common')), done: done.length, total: states.length };
}

/** Le libellé du bouton posé sur l'étagère. */
export function shelfLabel(shelf: Shelf): string {
  const name = 'L’étagère à trophées';
  return shelf.total ? `${name} : ${shelf.done} ${shelf.done > 1 ? 'défis' : 'défi'} sur ${shelf.total}` : `${name} : tes défis`;
}
