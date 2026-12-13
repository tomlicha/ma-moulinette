/**
 * Le personnage du coureur : `m`, celui d'origine, ou `f`, la cycliste. Seuls le visage (oreilles exclues), les cheveux
 * et le torse diffèrent ; le reste du corps, les poses et les tenues sont communs.
 */
export type Figure = 'm' | 'f';

export const FIGURES: readonly Figure[] = ['m', 'f'];

export const isFigure = (v: unknown): v is Figure => v === 'm' || v === 'f';
