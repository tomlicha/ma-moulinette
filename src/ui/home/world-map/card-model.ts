import { tr } from '../../../shared/i18n/tr';
import type { CourseDef } from '../../../domain/course/network';
import { fmt1 } from '../../ride/hud-model';
import { courseSummary } from '../course-selection';

export interface CourseCard {
  name: string;
  /** Les chiffres en grand dans la fiche. */
  chips: { value: string; label: string }[];
  /** La ligne sous le nom, sur la pastille. */
  pinLine: string;
  /** Sources à créditer (vraies routes). */
  credit: string | undefined;
  /** Le profil d'altitude vaut d'être dessiné : pas celui d'une piste, un simple trait. */
  profile: boolean;
}

/** Les pistes : elles s'annoncent par leur tour, sans profil. */
const TRACKS = new Set(['velodrome', 'stade']);

/** Ce que la carte des parcours dit d'un parcours. Les pistes (vélodrome, stade) s'annoncent par leur tour. */
export function courseCard(course: CourseDef, stats: { lengthM: number; climbM: number; maxGradePct: number }): CourseCard {
  const track = TRACKS.has(course.id);
  const base = { name: course.name, credit: course.credit, profile: !track };
  const flat = { value: tr('plat'), label: tr('relief') };
  if (track) {
    const lap = `${Math.round(stats.lengthM / 10) * 10} m`;
    return { ...base, chips: [{ value: lap, label: tr('le tour') }, flat], pinLine: tr('piste de {lap}', { lap }) };
  }
  const km = { value: fmt1(stats.lengthM / 1000), label: 'km' };
  // Le même seuil que « plat » dans `courseSummary`.
  const chips =
    stats.climbM >= 40
      ? [km, { value: `+${Math.round(stats.climbM / 10) * 10}`, label: tr('m montés') }, { value: `${Math.round(stats.maxGradePct)}\u00a0%`, label: tr('pente max') }]
      : [km, flat];
  return { ...base, chips, pinLine: courseSummary(stats) };
}
