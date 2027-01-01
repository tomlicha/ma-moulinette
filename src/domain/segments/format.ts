import { decimalMark } from '../../shared/i18n/tr';
import { segmentGradePct, segmentLengthM, type Segment } from './catalog';

const decimal = (n: number) => decimalMark(n.toFixed(1)).replace('-', '−');

/** « 1,3 km » ou « 380 m ». */
export const formatLength = (m: number): string => (m >= 1000 ? `${decimal(m / 1000)} km` : `${Math.round(m)} m`);

/** Un segment en quelques chiffres : « 1,3 km · 7,3 % » pour ce qui monte ou descend, sa longueur seule pour le reste. */
export const segmentFigures = (s: Segment): string =>
  s.kind === 'climb' || s.kind === 'bend' || s.kind === 'descent' ? `${formatLength(segmentLengthM(s))} · ${decimal(segmentGradePct(s))} %` : formatLength(segmentLengthM(s));

/** 38,4 s ; 4:12,3 ; 1:02:03,4. */
export function formatEffort(ms: number): string {
  const tenths = Math.round(ms / 100);
  const s = Math.floor(tenths / 10) % 60;
  const m = Math.floor(tenths / 600) % 60;
  const h = Math.floor(tenths / 36_000);
  const two = (n: number) => String(n).padStart(2, '0');
  const t = tenths % 10;
  if (h) return `${h}:${two(m)}:${two(s)},${t}`;
  return m ? `${m}:${two(s)},${t}` : `${s},${t} s`;
}
