import { tr } from '../../shared/i18n/tr';
import type { ShowcaseState } from '../../app/garage-showcase';
import { showcaseOf, type PlaceKind } from '../../domain/garage/showcase';
import { challengeCard, doneCount, type ChallengeCard } from '../progress/closet-model';

/** Une place de la vitrine, en bouton. */
export interface PlaceButton {
  id: string;
  kind: PlaceKind;
  label: string;
  pressed: boolean;
}

export interface ShowcasePanel {
  /** Les réussis sur le total, au-dessus du titre. */
  count: string;
  card: ChallengeCard;
  places: PlaceButton[];
}

/** Ce que montre le panneau de la vitrine (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md). Sans DOM : se teste seul. */
export function showcasePanel(s: ShowcaseState): ShowcasePanel {
  const kinds = showcaseOf(s.states).places;
  return {
    count: doneCount(s.states),
    card: challengeCard(s.states[s.selected]!),
    places: s.states.map((st, i) => ({
      id: st.challenge.id,
      kind: kinds[i]!.kind,
      label: st.done ? tr('{title}, réussi', { title: st.challenge.title }) : tr('Défi caché : {riddle}', { riddle: st.challenge.riddle }),
      pressed: i === s.selected,
    })),
  };
}
