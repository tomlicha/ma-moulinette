import { tr } from '../../shared/i18n/tr';
import type { RiderSheetState } from '../../app/garage-rider-sheet';
import { HR_SCALE_ERROR } from '../../domain/hr/hr-zones';
import { formatPace } from '../../domain/run/pace';
import { paceRangeText, paceZoneRanges } from '../../domain/run/pace-zones';
import { wattsPerKg } from '../../domain/sim/rider-limits';
import { powerRangeText, zoneRangesW } from '../../domain/workout/zones';

export interface RiderPanel {
  kicker: string;
  wkg: string;
  /** `share` : la part de la barre, de 0 à 1. */
  power: { id: string; label: string; range: string; share: number }[];
  pace: { text: string; zones: { id: string; label: string; range: string }[] };
  /** `from` : le premier battement de la zone (vide pour la première) ; `value` : le plafond saisi (absent pour la dernière). */
  heart: { n: number; from: string; value: string | undefined }[];
  heartError: string;
}

/** Ce que le panneau du coureur écrit, d'après l'état de sa fiche. */
export function riderPanel(s: RiderSheetState): RiderPanel {
  const zones = zoneRangesW(s.ftpW);
  // La dernière zone n'a pas de plafond : la barre va un cinquième au-delà de son départ.
  const top = Math.round(zones.at(-1)!.fromW! * 1.2);
  const from = (i: number): string => {
    if (i === 0) return '';
    const below = Number(s.heart[i - 1]);
    return below ? String(below + 1) : '…';
  };
  return {
    kicker: s.sport === 'run' ? tr('Coureur') : tr('Cycliste'),
    wkg: wattsPerKg(s.ftpW, s.massKg),
    power: zones.map((z) => ({ id: z.id, label: `${z.id.toUpperCase()} · ${z.name}`, range: powerRangeText(z), share: (z.toW ?? top) / top })),
    pace: { text: formatPace(s.paceSPerKm), zones: paceZoneRanges(s.paceSPerKm).map((z) => ({ id: z.id, label: `${z.id.toUpperCase()} ${z.name}`, range: paceRangeText(z) })) },
    heart: [...s.heart, undefined].map((value, i) => ({ n: i + 1, from: from(i), value })),
    heartError: s.heartInvalid ? HR_SCALE_ERROR : '',
  };
}
