import type { DressState } from '../../app/dressing-state';
import { CLOSET_PER_PAGE, pageCount, slotPieces } from '../../domain/progress/wardrobe/closet-content';
import { pieceById, slotsOf, type Slot, type WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import type { Figure } from '../../shared/figure';
import { figureChoices } from '../shared/figure-choices';
import { choicesLabel, ORIGIN_SWATCH, originLabel, slotCounts, slotLabel, swatchOf } from '../progress/closet-model';

export interface WardrobePanel {
  title: string;
  level: string;
  figures: { figure: Figure; label: string; pressed: boolean }[];
  sports: { sport: WardrobeSport; label: string; pressed: boolean }[];
  slots: { slot: Slot; label: string; count: number; pressed: boolean }[];
  slotTitle: string;
  pieces: { id: string | undefined; name: string; swatch: string; worn: boolean; badge?: 'Porté' | 'Défi' }[];
  pager: { page: number; pages: number };
  /** Le bouton doré d'un niveau en attente. */
  choose?: string;
  /** En choix : les pièces offertes, celle qu'il essaie marquée. */
  offers?: { id: string; name: string; slotLabel: string; swatch: string; trying: boolean }[];
  after?: string;
}

const SPORTS: readonly [WardrobeSport, string][] = [
  ['bike', 'Vélo'],
  ['run', 'Course'],
];

/**
 * Ce que le panneau du vestiaire du garage montre (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md), à
 * partir de l'état que tient `GarageDressing`. Sans DOM : se teste seul.
 */
export function wardrobePanel(s: DressState): WardrobePanel {
  const c = s.content;
  const slot = slotsOf(c.sport).includes(s.slot) ? s.slot : 'jersey';
  const pages = pageCount(c.owned, slot);
  const page = Math.max(0, Math.min(s.page, pages - 1));
  const worn = c.outfit[slot] && pieceById(c.outfit[slot])?.slot === slot ? c.outfit[slot] : undefined;
  const choosing = s.mode === 'choice' && c.pending;
  return {
    title: choosing ? `Niveau ${c.pending!.level}` : 'Ma tenue',
    level: `Niveau ${c.level.level}`,
    figures: figureChoices(c.figure),
    sports: SPORTS.map(([sport, label]) => ({ sport, label, pressed: sport === c.sport })),
    slots: slotCounts(c.owned, c.sport).map((x) => ({ ...x, pressed: x.slot === slot })),
    slotTitle: slotLabel(slot, c.sport),
    pieces: slotPieces(c.owned, slot)
      .slice(page * CLOSET_PER_PAGE, (page + 1) * CLOSET_PER_PAGE)
      .map((p) => {
        const on = worn === p?.id;
        const badge = on ? 'Porté' : p?.from === 'challenge' ? 'Défi' : undefined;
        return { id: p?.id, name: p?.name ?? originLabel(slot), swatch: p ? swatchOf(p) : ORIGIN_SWATCH[slot], worn: on, ...(badge ? { badge } : {}) };
      }),
    pager: { page, pages },
    ...(c.pending ? { choose: `${choicesLabel(c.pending.count)} ›` } : {}),
    ...(choosing
      ? {
          offers: c.pending!.offer.map((p) => ({ id: p.id, name: p.name, slotLabel: slotLabel(p.slot, c.sport), swatch: swatchOf(p), trying: p.id === s.trying })),
          after: c.pending!.count > 1 ? `Encore ${choicesLabel(c.pending!.count - 1)} après celle-ci.` : '',
        }
      : {}),
  };
}
