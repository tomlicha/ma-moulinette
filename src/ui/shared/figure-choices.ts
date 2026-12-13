import { FIGURES, type Figure } from '../../shared/figure';

const FIGURE_LABEL: Record<Figure, string> = { m: 'Homme', f: 'Femme' };

/** Les deux personnages (vestiaire, fenêtre du nom), celui qu'on porte enfoncé. */
export const figureChoices = (current: Figure) => FIGURES.map((figure) => ({ figure, label: FIGURE_LABEL[figure], pressed: figure === current }));
