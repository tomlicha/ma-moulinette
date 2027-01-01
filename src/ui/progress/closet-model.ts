import { locale, tr } from '../../shared/i18n/tr';
import type { ChallengeState } from '../../domain/progress/challenges/challenges';
import { CHALLENGE_POINTS } from '../../domain/progress/challenges/model';
import { GLASSES_NAME, type Glasses } from '../../domain/progress/wardrobe/glasses';
import { glassesArt, pieceArt, slotArt } from './piece-art';
import { pieceById, slotsOf, type Paint, type Piece, type Slot, type WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import { dropsLabel, number } from './progress-text';
export { figureChoices } from '../shared/figure-choices';

/** Ce que le vestiaire et le mur des défis écrivent et peignent (docs/design/defis.md). */

const SLOT_LABEL: Record<Slot, string> = {
  jersey: 'Maillot',
  shorts: 'Cuissard',
  helmet: 'Casque',
  helmetmodel: 'Modèle de casque',
  leather: 'Cuir',
  glasses: 'Lunettes',
  lens: 'Verres',
  shoe: 'Chaussures',
  sock: 'Chaussettes',
  glove: 'Gants',
  frame: 'Cadre',
  tape: 'Guidoline',
  saddle: 'Selle',
  tyre: 'Pneus',
  wheels: tr('Roues'),
  bike: 'Modèle',
  frontwheel: 'Roue avant',
  wheel: 'Roue arrière',
  frontbottle: 'Bidon avant',
  rearbottle: 'Bidon de selle',
};

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
const finish = (p: Paint) => ((p.metalness ?? 0) > 0.5 ? `linear-gradient(135deg, #fff 0%, ${hex(p.color)} 45%, #fff 58%, ${hex(p.color)} 100%)` : hex(p.color));

/** La pastille d'une paire de lunettes : le dessin de son modèle sur fond crème. */
const glassesSwatch = (model: Glasses) => artSwatch(glassesArt(model));
/** Un dessin sur fond crème, pour une pièce qu'une couleur ne suffit pas à dire. */
const artSwatch = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / 82% no-repeat, #f1e6d2`;

/** La pastille d'une pièce : sa couleur, un reflet pour un métal, ses bandes quand elle en peint plusieurs ; le dessin d'une forme. */
export function swatchOf(piece: Piece): string {
  if (piece.shape?.glasses) return glassesSwatch(piece.shape.glasses);
  // Un modèle de vélo se reconnaît à son dessin, pas à ses peintures.
  if (piece.shape?.bike) return artSwatch(pieceArt(piece));
  const paints = Object.values(piece.paint);
  if (!paints.length) return artSwatch(pieceArt(piece));
  if (paints.length === 1) return finish(paints[0]!);
  const share = 100 / paints.length;
  return `linear-gradient(135deg, ${paints.map((p, i) => `${hex(p.color)} ${Math.round(i * share)}% ${Math.round((i + 1) * share)}%`).join(', ')})`;
}

/** La tenue d'origine, par emplacement : les couleurs par défaut des modèles. */
export const ORIGIN_SWATCH: Record<Slot, string> = {
  jersey: '#5be3c9',
  shorts: '#16181d',
  helmet: '#f4f4f0',
  helmetmodel: artSwatch(slotArt('helmetmodel', '#f4f4f0')),
  leather: '#2c292a',
  glasses: glassesSwatch('shield'),
  lens: '#ff8a3c',
  shoe: '#f4f4f0',
  sock: '#5be3c9',
  glove: '#d9a47e',
  frame: '#5be3c9',
  tape: '#16181d',
  saddle: '#16181d',
  tyre: '#141518',
  bike: artSwatch(slotArt('frame', '#5be3c9')),
  wheels: artSwatch(slotArt('tyre', '#8b9099')),
  frontwheel: artSwatch(slotArt('tyre', '#8b9099')),
  wheel: artSwatch(slotArt('tyre', '#8b9099')),
  frontbottle: artSwatch(slotArt('frontbottle', '#c9ced6')),
  rearbottle: artSwatch(slotArt('rearbottle', '#c9ced6')),
};

/** Le nom de l'origine d'un emplacement : sans gants, on roule mains nues ; les lunettes d'origine sont un grand écran ; sans choix, on roule sur le vélo de route. */
export const originLabel = (slot: Slot): string => ORIGIN_NAME[slot] ?? 'Origine';
const ORIGIN_NAME: Partial<Record<Slot, string>> = { helmetmodel: 'Casque aéro', leather: 'Noir', glove: 'Mains nues', glasses: GLASSES_NAME.shield, bike: 'Vélo de route', wheels: tr('D’origine'), frontwheel: 'À rayons', wheel: 'À rayons', frontbottle: 'Sans bidon', rearbottle: 'Sans bidon' };

/** Le nom d'un emplacement : le casque est une casquette en course à pied. */
export const slotLabel = (slot: Slot, sport: WardrobeSport): string => (slot === 'helmet' && sport === 'run' ? 'Casquette' : SLOT_LABEL[slot]);

/** Les emplacements du sport, avec le nombre de pièces qu'on possède pour chacun. */
export function slotCounts(owned: readonly Piece[], sport: WardrobeSport): { slot: Slot; label: string; count: number }[] {
  return slotsOf(sport).map((slot) => ({ slot, label: slotLabel(slot, sport), count: owned.filter((p) => p.slot === slot).length }));
}

/**
 * Les emplacements réunis sous une seule entrée, avec un sous-menu : le casque (sa couleur, son modèle) et les lunettes
 * (leur modèle, leurs verres). Le premier de chaque entrée lui donne son nom et son dessin. La couleur du casque à boudins
 * est son cuir (`shownSlot`) : des deux volets Couleur, un seul paraît.
 */
const MERGED: readonly (readonly (readonly [Slot, string])[])[] = [
  [['helmet', 'Couleur'], ['leather', 'Couleur'], ['helmetmodel', 'Modèle']],
  [['glasses', 'Modèle'], ['lens', 'Verres']],
];
const mergedWith = (slot: Slot) => MERGED.find((parts) => parts.some(([s]) => s === slot));

/** L'entrée du vestiaire qui montre cet emplacement. */
export const menuSlotOf = (slot: Slot): Slot => mergedWith(slot)?.[0]?.[0] ?? slot;

/** Les entrées du sport : une par emplacement, les paires réunies n'en font qu'une, qui compte les pièces des deux. */
export function menuSlots(owned: readonly Piece[], sport: WardrobeSport): { slot: Slot; label: string; count: number }[] {
  const all = slotCounts(owned, sport);
  return all
    .filter((s) => menuSlotOf(s.slot) === s.slot)
    .map((s) => ({ ...s, count: all.filter((x) => menuSlotOf(x.slot) === s.slot).reduce((n, x) => n + x.count, 0) }));
}

/** L'emplacement à montrer pour `slot`, selon ce qu'on porte : la couleur du casque à boudins est celle de son cuir. */
export function shownSlot(slot: Slot, outfit: Readonly<Partial<Record<Slot, string>>>): Slot {
  if (slot !== 'helmet' && slot !== 'leather') return slot;
  const worn = outfit.helmetmodel === undefined ? undefined : pieceById(outfit.helmetmodel);
  return worn?.shape?.helmetModel === 'leather' ? 'leather' : 'helmet';
}

/** Le sous-menu de l'emplacement regardé ; vide quand il n'y a qu'une partie (la casquette n'a pas de modèle). */
export function subSlots(slot: Slot, sport: WardrobeSport, outfit: Readonly<Partial<Record<Slot, string>>> = {}): { slot: Slot; label: string; pressed: boolean }[] {
  const parts = (mergedWith(slot) ?? []).filter(([s]) => slotsOf(sport).includes(s) && shownSlot(s, outfit) === s);
  return parts.length < 2 ? [] : parts.map(([s, label]) => ({ slot: s, label, pressed: s === slot }));
}

/** Le bouton d'achat d'une pièce essayée (garage et « Ta tenue »). */
export interface BuyButton {
  id: string;
  label: string;
  enabled: boolean;
}

/** « Acheter », puis « Confirmer l’achat » ; sans assez de gouttes, ce qui manque. */
export function buyButton(piece: Piece, balance: number, confirming: boolean): BuyButton {
  const price = piece.price!;
  if (balance < price) return { id: piece.id, label: tr('Il manque {drops}', { drops: dropsLabel(price - balance) }), enabled: false };
  return { id: piece.id, label: confirming ? tr('Confirmer l’achat') : tr('Acheter · {drops}', { drops: dropsLabel(price) }), enabled: true };
}

export const choicesLabel = (n: number) => (n > 1 ? `${n} pièces à choisir` : '1 pièce à choisir');

export interface ChallengeCard {
  id: string;
  kind: 'done' | 'hidden' | 'hinted';
  /** Le nom du défi réussi, « ? » sinon. */
  title: string;
  /** L'énigme, ou la date de la réussite. */
  line: string;
  /** Avancement d'un cumul dont l'indice est donné, de 0 à 1. */
  progress?: { share: number; label: string };
  /** Ce que le détail ajoute. */
  detail: string[];
  swatch?: string;
}

const dayText = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

export function challengeCard(state: ChallengeState): ChallengeCard {
  const { challenge: c, value } = state;
  const points = `${CHALLENGE_POINTS[c.rarity]} points`;
  if (state.unlockedBy) {
    const piece = pieceById(c.reward);
    return {
      id: c.id,
      kind: 'done',
      title: c.title,
      line: `Réussi le ${dayText(state.unlockedBy.day)}`,
      detail: [c.condition, `${piece?.name ?? 'Une pièce'} · ${points}`],
      ...(piece ? { swatch: swatchOf(piece) } : {}),
    };
  }
  const base = { id: c.id, title: '?', line: c.riddle };
  if (!state.hinted) return { ...base, kind: 'hidden', detail: ['Récompense cachée', points] };
  const unit = c.family === 'mountain' ? ' m' : '';
  return {
    ...base,
    kind: 'hinted',
    progress: { share: value / c.target, label: `${number(Math.floor(value))} / ${number(c.target)}${unit}` },
    detail: [c.hint!, 'Récompense cachée', points],
  };
}

export const doneCount = (states: readonly ChallengeState[]) => `${states.filter((s) => s.done).length} sur ${states.length}`;
