/** Ce qu'on dit à qui pédale encore : dans le récapitulatif (`soon`), puis sur la route une fois fermé (`done`). */
import { tr } from '../../shared/i18n/tr';

const TEXTS = {
  bike: { soon: tr('Tu pédales encore\u00a0: la sortie continue'), done: tr('La sortie continue') },
  run: { soon: tr('Tu cours encore\u00a0: la course continue'), done: tr('La course continue') },
  group: { soon: tr('La séance de groupe est finie\u00a0: tu continues en solo'), done: tr('La séance de groupe est finie\u00a0: tu continues en solo') },
} as const;

export const carryOnText = (kind: keyof typeof TEXTS) => TEXTS[kind];
