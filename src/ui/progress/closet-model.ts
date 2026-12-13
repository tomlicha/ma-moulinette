import type { ChallengeState } from '../../domain/progress/challenges/challenges';
import { CHALLENGE_POINTS } from '../../domain/progress/challenges/model';
import { GLASSES_NAME, type Glasses } from '../../domain/progress/wardrobe/glasses';
import { glassesArt } from './piece-art';
import { pieceById, slotsOf, type Paint, type Piece, type Slot, type WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import { number } from './progress-text';
import { FIGURES, type Figure } from '../../shared/figure';

/** Ce que le vestiaire et le mur des défis écrivent et peignent (docs/design/defis.md). */

const SLOT_LABEL: Record<Slot, string> = {
  jersey: 'Maillot',
  shorts: 'Cuissard',
  helmet: 'Casque',
  glasses: 'Lunettes',
  lens: 'Verres',
  shoe: 'Chaussures',
  sock: 'Chaussettes',
  glove: 'Gants',
  frame: 'Cadre',
  tape: 'Guidoline',
  saddle: 'Selle',
  tyre: 'Pneus',
};

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
const finish = (p: Paint) => ((p.metalness ?? 0) > 0.5 ? `linear-gradient(135deg, #fff 0%, ${hex(p.color)} 45%, #fff 58%, ${hex(p.color)} 100%)` : hex(p.color));

/** La pastille d'une paire de lunettes : le dessin de son modèle sur fond crème. */
const glassesSwatch = (model: Glasses) => `url("data:image/svg+xml,${encodeURIComponent(glassesArt(model))}") center / 82% no-repeat, #f1e6d2`;

/** La pastille d'une pièce : sa couleur, un reflet pour un métal, ses bandes quand elle en peint plusieurs ; le dessin des lunettes. */
export function swatchOf(piece: Piece): string {
  if (piece.shape) return glassesSwatch(piece.shape.glasses);
  const paints = Object.values(piece.paint);
  if (paints.length === 1) return finish(paints[0]!);
  const share = 100 / paints.length;
  return `linear-gradient(135deg, ${paints.map((p, i) => `${hex(p.color)} ${Math.round(i * share)}% ${Math.round((i + 1) * share)}%`).join(', ')})`;
}

/** La tenue d'origine, par emplacement : les couleurs par défaut des modèles. */
export const ORIGIN_SWATCH: Record<Slot, string> = {
  jersey: '#5be3c9',
  shorts: '#16181d',
  helmet: '#f4f4f0',
  glasses: glassesSwatch('shield'),
  lens: '#ff8a3c',
  shoe: '#f4f4f0',
  sock: '#5be3c9',
  glove: '#d9a47e',
  frame: '#5be3c9',
  tape: '#16181d',
  saddle: '#16181d',
  tyre: '#141518',
};

/** Le nom de l'origine d'un emplacement : sans gants, on roule mains nues ; les lunettes d'origine sont un grand écran. */
export const originLabel = (slot: Slot): string => (slot === 'glove' ? 'Mains nues' : slot === 'glasses' ? GLASSES_NAME.shield : 'Origine');

/** Le nom d'un emplacement : le casque est une casquette en course à pied. */
export const slotLabel = (slot: Slot, sport: WardrobeSport): string => (slot === 'helmet' && sport === 'run' ? 'Casquette' : SLOT_LABEL[slot]);

/** Les emplacements du sport, avec le nombre de pièces qu'on possède pour chacun. */
export function slotCounts(owned: readonly Piece[], sport: WardrobeSport): { slot: Slot; label: string; count: number }[] {
  return slotsOf(sport).map((slot) => ({ slot, label: slotLabel(slot, sport), count: owned.filter((p) => p.slot === slot).length }));
}

const FIGURE_LABEL: Record<Figure, string> = { m: 'Homme', f: 'Femme' };

/** Les deux personnages du vestiaire, celui qu'on porte enfoncé. */
export const figureChoices = (current: Figure) => FIGURES.map((figure) => ({ figure, label: FIGURE_LABEL[figure], pressed: figure === current }));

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

const dayText = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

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
