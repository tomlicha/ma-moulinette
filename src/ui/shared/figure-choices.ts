import { tr } from '../../shared/i18n/tr';
import { FIGURES, type Figure } from '../../shared/figure';

const FIGURE_LABEL: Record<Figure, string> = { m: tr('Homme'), f: tr('Femme') };

/** Les deux personnages (vestiaire, fenêtre du nom), celui qu'on porte enfoncé. */
export const figureChoices = (current: Figure) => FIGURES.map((figure) => ({ figure, label: FIGURE_LABEL[figure], pressed: figure === current }));
