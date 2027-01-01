import { tr } from '../../shared/i18n/tr';
import { digestWorkout, type WorkoutCategory } from '../../domain/workout/summary';
import type { Workout } from '../../domain/workout/model';
import { profilePeakW, profileShapes, type ProfileShape } from '../../domain/workout/profile';
import { rideScale, type IntensityScale } from '../../domain/workout/scale';
import type { DayMark } from '../../domain/workout/schedule';

export const PROFILE_W = 1000;
export const PROFILE_H = 120;

export type CategoryFilter = 'all' | WorkoutCategory;

export const FILTERS: { id: CategoryFilter; label: string }[] = [
  { id: 'all', label: tr('Toutes') },
  { id: 'endurance', label: tr('Endurance') },
  { id: 'seuil', label: tr('Seuil') },
  { id: 'vo2', label: tr('VO2') },
];

/** Une séance telle que l'accueil la présente : tout est déjà du texte ou des formes, la vue ne calcule rien. */
export interface WorkoutCardModel {
  /** `lib:<id>`, `sample:<id>` ; vide pour la sortie libre. */
  value: string;
  name: string;
  /** La pastille de date de sa ligne, pour une séance planifiée. */
  mark?: DayMark;
  category: WorkoutCategory | undefined;
  /** « 50 min » */
  duration: string;
  /** « 50′ » */
  durationShort: string;
  /** « 50 min · 207 W » : sous le nom, quand la séance est repliée. */
  line: string;
  /** « 50 min · 2 × 20′ à 207 W » : la carte de l'iPhone. */
  phoneLine: string;
  shapes: ProfileShape[];
  /** FTP du coureur utilisée pour ce profil, en W (en course, l'unité de dessin des allures). */
  ftpW: number;
  /** La référence du profil, sur son axe : « FTP 245 W », ou « Seuil 5:00 /km » en course. */
  refLabel: string;
  /** Comment la séance se suit : « ERG » à vélo, « à l'allure » en course (le coureur règle sa bande). */
  mode: string;
  /** Position de la FTP dans le profil (0 en haut, `PROFILE_H` en bas). */
  ftpY: number;
  stats: { value: string; label: string }[];
  /** Part du temps dans chaque zone (0 à 1), pour la barre. */
  zoneShares: { zone: string; share: number }[];
}

export const fmtMinutes = (s: number) => `${Math.max(1, Math.round(s / 60))}`;

const FOLLOW: Record<string, string> = { z1: 'Z1', z2: 'Z2', z3: 'Z3', z4: 'Z4', z5: 'Z5', z6: 'Z6' };

/**
 * La carte d'une séance à l'échelle de son sport : la FTP du coureur (un nombre suffit) à vélo, son allure au seuil en
 * course à pied (les efforts se disent alors en allure, « 4:46 /km »).
 */
export function workoutCard(value: string, w: Workout, scale: number | IntensityScale): WorkoutCardModel {
  const sc = typeof scale === 'number' ? rideScale(scale) : scale;
  const ftpW = sc.ref;
  const run = sc.sport === 'run';
  const d = digestWorkout(w, ftpW);
  const effort = sc.value(d.effortW / ftpW);
  const min = fmtMinutes(d.totalS);
  const iv = d.intervals;
  const structure = iv ? `${iv.count} × ${fmtMinutes(iv.durationS)}′` : tr('{min}′ continu', { min });
  let recovery = tr('sans pause');
  if (iv?.recoveryS) {
    const rest = fmtMinutes(iv.recoveryS);
    recovery = iv.recoveryW ? tr('récup {recovery}′ à {effort}', { recovery: rest, effort: sc.value(iv.recoveryW / ftpW) }) : tr('récup {recovery}′', { recovery: rest });
  }
  const peak = profilePeakW(w, ftpW);
  const share = (z: string) => d.zones[z as keyof typeof d.zones] / (d.totalS || 1);
  return {
    value,
    name: w.name,
    category: d.category,
    duration: `${min} min`,
    durationShort: `${min}′`,
    line: `${min} min · ${effort}`,
    phoneLine: `${min} min · ${iv ? tr('{structure} à {effort}', { structure, effort }) : effort}${run ? '' : ' · ERG'}`,
    shapes: profileShapes(w, ftpW, PROFILE_W, PROFILE_H, sc.zoneOf),
    ftpW,
    refLabel: sc.refLabel.replace(' · ', ' '),
    mode: run ? tr('à l’allure') : 'ERG',
    ftpY: +(PROFILE_H - (ftpW / peak) * PROFILE_H).toFixed(2),
    stats: [
      { value: effort, label: run ? tr('effort · {pct} % du seuil', { pct: d.effortPct }) : tr('effort · {pct} % FTP', { pct: d.effortPct }) },
      { value: structure, label: recovery },
      { value: FOLLOW[d.dominant.zone]!, label: tr('{n} % du temps', { n: Math.round(d.dominant.share * 100) }) },
    ],
    zoneShares: [...sc.zones.map((z) => z.id), 'free'].map((z) => ({ zone: z, share: share(z) })).filter((z) => z.share > 0),
  };
}

/** Une séance planifiée porte sa pastille de date dans la liste ; la carte du téléphone, sans pastille, l'écrit en tête. */
export function datedCard(card: WorkoutCardModel, when: string | undefined, mark: DayMark | undefined): WorkoutCardModel {
  return { ...card, ...(mark ? { mark } : {}), ...(when ? { phoneLine: `${when} · ${card.phoneLine}` } : {}) };
}

/** Les cartes qui passent le filtre. */
export function filterCards(cards: WorkoutCardModel[], filter: CategoryFilter): WorkoutCardModel[] {
  return filter === 'all' ? cards : cards.filter((c) => c.category === filter);
}
