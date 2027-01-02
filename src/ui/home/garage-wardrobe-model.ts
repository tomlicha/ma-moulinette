import { tr } from '../../shared/i18n/tr';
import type { DressState } from '../../app/dressing-state';
import { CLOSET_PER_PAGE, pageCount, slotCells, slotPieces } from '../../domain/progress/wardrobe/closet-content';
import { BIKE_PARTS, pieceById, RECORD_CHOICE, recordCard, slotsOf, type Paints, type Slot, type WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import type { Figure } from '../../shared/figure';
import { figureChoices } from '../shared/figure-choices';
import { backLabel, buyButton, type BuyButton, choicesLabel, groupFace, groupLabel, menuSlotOf, menuSlots, originLabel, shownSlot, slotLabel, subSlots } from '../progress/closet-model';
import { tileArt } from '../progress/piece-tile-art';
import { dropsLabel } from '../progress/progress-text';
import { outfitWith, paintsOf, withRecordJersey } from '../../domain/progress/wardrobe/wardrobe';

export interface WardrobePanel {
  title: string;
  level: string;
  /** Les gouttes qu'il reste à dépenser. */
  balance: string;
  figures: { figure: Figure; label: string; pressed: boolean }[];
  sports: { sport: WardrobeSport; label: string; pressed: boolean }[];
  /** À vélo, deux sous-menus : la tenue et le vélo ; `first`, l'emplacement que montre chacun en s'ouvrant. */
  groups?: { group: 'outfit' | 'bike'; label: string; pressed: boolean; first: Slot }[];
  /**
   * `paints` : la tenue à photographier pour la case (ce qu'on porte, la pièce de la case à sa place) ; `art` : son dessin,
   * montré si la photo ne peut pas se faire.
   */
  slots: { slot: Slot; label: string; count: number; pressed: boolean; art: string; paints: Paints }[];
  /** L'emplacement dont la grille montre les pièces, et combien on en possède. */
  slot: Slot;
  count: number;
  /** Le sous-menu d'une entrée qui réunit deux emplacements (casque, lunettes). */
  parts?: { slot: Slot; label: string; pressed: boolean }[];
  slotTitle: string;
  /** `badge` : « Porté » ou « Défi », dans la langue de la page ; `price` : une pièce à vendre ; `trying` : celle qu'il porte à l'essai. */
  pieces: { id: string | undefined; name: string; art: string; paints: Paints; worn: boolean; badge?: string; price?: string; trying?: boolean; group?: 'open' | 'back' }[];
  /** Le bouton d'achat de la pièce essayée. */
  buy?: BuyButton;
  pager: { page: number; pages: number };
  /** Le bouton doré d'un niveau en attente. */
  choose?: string;
  /** En choix : les pièces offertes, celle qu'il essaie marquée. */
  offers?: { id: string; slot: Slot; name: string; slotLabel: string; art: string; paints: Paints; trying: boolean }[];
  after?: string;
}

const SPORTS: readonly [WardrobeSport, string][] = [
  ['bike', tr('Vélo')],
  ['run', tr('Course')],
];

/**
 * Ce que le panneau du vestiaire du garage montre (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md), à
 * partir de l'état que tient `GarageDressing`. Sans DOM : se teste seul.
 */
export function wardrobePanel(s: DressState): WardrobePanel {
  const c = s.content;
  const slot = shownSlot(slotsOf(c.sport).includes(s.slot) ? s.slot : 'jersey', c.outfit);
  const pages = pageCount(c.owned, slot, c.record, c.shop, s.group);
  const tried = s.mode === 'outfit' ? c.shop.find((x) => x.id === s.trying && x.slot === slot) : undefined;
  const page = Math.max(0, Math.min(s.page, pages - 1));
  // Le maillot d'un record choisi et détenu : c'est lui qu'on porte.
  const chosen = withRecordJersey(c.outfit, c.record);
  const record = c.record && c.outfit[RECORD_CHOICE] === 'on' ? recordCard(c.record) : undefined;
  const own = c.outfit[slot] && pieceById(c.outfit[slot])?.slot === slot ? c.outfit[slot] : undefined;
  const worn = slot === 'jersey' && record ? record.id : own;
  const choosing = s.mode === 'choice' && c.pending;
  const around = paintsOf(chosen);
  const part = (x: Slot) => BIKE_PARTS.includes(x);
  const all = menuSlots(c.owned, c.sport);
  const menu = menuSlotOf(slot);
  const parts = subSlots(slot, c.sport, c.outfit);
  const grouped = all.some((x) => part(x.slot)) && all.some((x) => !part(x.slot));
  const onBike = part(slot);
  const wornIn = (x: Slot) => {
    if (x === 'jersey' && record) return record;
    const p = c.outfit[x] === undefined ? undefined : pieceById(c.outfit[x]);
    return p?.slot === x ? p : undefined;
  };
  const dressed = (x: Slot, id: string | undefined): Paints => {
    if (c.record && id === recordCard(c.record).id) return paintsOf(withRecordJersey({ ...c.outfit, [RECORD_CHOICE]: 'on' }, c.record));
    return paintsOf(outfitWith(c.outfit, x, id === undefined ? undefined : pieceById(id)));
  };
  return {
    title: choosing ? tr('Niveau {level}', { level: c.pending!.level }) : tr('Ta tenue'),
    level: tr('Niveau {level}', { level: c.level.level }),
    balance: dropsLabel(c.balance),
    figures: figureChoices(c.figure),
    sports: SPORTS.map(([sport, label]) => ({ sport, label, pressed: sport === c.sport })),
    ...(grouped
      ? {
          groups: [
            { group: 'outfit' as const, label: tr('Tenue'), pressed: !onBike, first: all.find((x) => !part(x.slot))!.slot },
            { group: 'bike' as const, label: tr('Vélo'), pressed: onBike, first: all.find((x) => part(x.slot))!.slot },
          ],
        }
      : {}),
    slots: all.filter((x) => !grouped || part(x.slot) === onBike).map((x) => ({ ...x, pressed: x.slot === menu, art: tileArt(x.slot, wornIn(x.slot), around), paints: around })),
    slot,
    count: slotPieces(c.owned, slot, c.record, c.shop).length - 1,
    ...(parts.length ? { parts } : {}),
    slotTitle: slotLabel(menu, c.sport),
    pieces: slotCells(c.owned, slot, s.group, c.record, c.shop)
      .slice(page * CLOSET_PER_PAGE, (page + 1) * CLOSET_PER_PAGE)
      .map((cell) => {
        if (cell.kind === 'back') return { id: undefined, name: backLabel(), art: '', paints: around, worn: false, group: 'back' as const };
        if (cell.kind === 'group') {
          const face = groupFace(cell.members, worn);
          const on = face.id === worn;
          return { id: undefined, name: groupLabel(), art: tileArt(slot, face, around), paints: dressed(slot, face.id), worn: on, ...(on ? { badge: tr('Porté') } : {}), group: 'open' as const };
        }
        const p = cell.piece;
        const on = worn === p?.id;
        const badge = on ? tr('Porté') : p?.from === 'challenge' ? tr('Défi') : undefined;
        const forSale = p && c.shop.includes(p) ? p : undefined;
        return {
          id: p?.id,
          name: p?.name ?? originLabel(slot),
          art: tileArt(slot, p, around),
          paints: dressed(slot, p?.id),
          worn: on,
          ...(badge ? { badge } : {}),
          ...(forSale ? { price: dropsLabel(forSale.price!), trying: forSale === tried } : {}),
        };
      }),
    pager: { page, pages },
    ...(tried ? { buy: buyButton(tried, c.balance, s.confirming) } : {}),
    ...(c.pending ? { choose: `${choicesLabel(c.pending.count)} ›` } : {}),
    ...(choosing
      ? {
          offers: c.pending!.offer.map((p) => ({ id: p.id, slot: p.slot, name: p.name, slotLabel: slotLabel(p.slot, c.sport), art: tileArt(p.slot, p, around), paints: dressed(p.slot, p.id), trying: p.id === s.trying })),
          after: c.pending!.count > 1 ? tr('Encore {n} après celle-ci.', { n: choicesLabel(c.pending!.count - 1) }) : '',
        }
      : {}),
  };
}
