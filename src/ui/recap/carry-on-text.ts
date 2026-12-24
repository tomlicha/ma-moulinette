/** Ce qu'on dit à qui pédale encore : dans le récapitulatif (`soon`), puis sur la route une fois fermé (`done`). */
const TEXTS = {
  bike: { soon: 'Tu pédales encore\u00a0: la sortie continue', done: 'La sortie continue' },
  run: { soon: 'Tu cours encore\u00a0: la course continue', done: 'La course continue' },
  group: { soon: 'La séance de groupe est finie\u00a0: tu continues en solo', done: 'La séance de groupe est finie\u00a0: tu continues en solo' },
} as const;

export const carryOnText = (kind: keyof typeof TEXTS) => TEXTS[kind];
