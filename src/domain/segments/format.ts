import { segmentGradePct, segmentLengthM, type Segment } from './catalog';

const decimal = (n: number) => n.toFixed(1).replace('.', ',');

/** « 1,3 km » ou « 380 m ». */
export const formatLength = (m: number): string => (m >= 1000 ? `${decimal(m / 1000)} km` : `${Math.round(m)} m`);

/** Un segment en quelques chiffres : « 1,3 km · 7,3 % » pour une montée, sa longueur seule pour un sprint, plat. */
export const segmentFigures = (s: Segment): string =>
  s.kind === 'climb' ? `${formatLength(segmentLengthM(s))} · ${decimal(segmentGradePct(s))} %` : formatLength(segmentLengthM(s));
