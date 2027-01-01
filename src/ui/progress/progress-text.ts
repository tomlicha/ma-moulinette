import { language, locale, ordinal, tr, trn } from '../../shared/i18n/tr';
import type { Highlight } from '../../domain/progress/highlights';
import type { Level } from '../../domain/progress/level';
import type { BestPower } from '../../domain/progress/ride-entry';
import type { Gain, ScoredRide } from '../../domain/progress/score';

/** Les mots de la progression : ce que les écrans disent des gains, des faits marquants et des niveaux. */

/** Le nom d'un parcours d'après son identifiant. */
export type CourseName = (id: string) => string | undefined;

export const number = (x: number, digits = 0) => x.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
const km = (m: number) => `${number(m / 1000, m < 100_000 ? 1 : 0)} km`;

/** Le rang d'une sortie : « 3ᵉ » en français (l'exposant des écrans), la forme de la langue ailleurs. */
export const nth = (n: number) => (language() === 'fr' ? `${n}ᵉ` : ordinal(n));
/** La monnaie de la boutique, gagnée en roulant. */
export const dropsLabel = (n: number) => trn(n, '{n} goutte', '{n} gouttes', { n: number(n) });
/** Les gouttes d'une sortie au récapitulatif ; rien pour zéro. */
export const dropsEarned = (n: number) => (n > 0 ? `+${dropsLabel(n)}` : undefined);

export function duration(seconds: number): string {
  const min = Math.round(seconds / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

export const WINDOW_LABEL: Record<keyof BestPower, string> = { s5: tr('5 secondes'), s60: tr('1 minute'), s300: tr('5 minutes'), s1200: tr('20 minutes') };
const BEST_TITLE: Record<keyof BestPower, string> = { s5: tr('Meilleur 5 secondes'), s60: tr('Meilleure minute'), s300: tr('Meilleur 5 minutes'), s1200: tr('Meilleur 20 minutes') };

const GAIN_LABEL: Record<Gain['kind'], string> = {
  effort: tr('Effort'),
  planned: tr('Séance faite le jour prévu'),
  blocks: tr('Tous les blocs tenus'),
  record: tr('Record personnel'),
  loop: tr('Parcours bouclé la première fois'),
  together: tr('Dix minutes à plusieurs'),
  challenge: tr('Défi découvert'),
};
const GAIN_ORDER = Object.keys(GAIN_LABEL) as Gain['kind'][];

/** Les lignes du détail : une par raison, les répétitions additionnées. */
export function gainLines(gains: readonly Gain[]): { label: string; points: number }[] {
  return GAIN_ORDER.flatMap((kind) => {
    const mine = gains.filter((g) => g.kind === kind);
    if (!mine.length) return [];
    const times = kind === 'record' || kind === 'loop' || kind === 'challenge' ? mine.length : 1;
    return [{ label: times > 1 ? `${GAIN_LABEL[kind]} × ${times}` : GAIN_LABEL[kind], points: mine.reduce((sum, g) => sum + g.points, 0) }];
  });
}

export function highlightText(h: Highlight, courseName: CourseName): { title: string; detail: string } {
  switch (h.kind) {
    case 'record':
      return { title: tr('{label} : {value}', { label: BEST_TITLE[h.window], value: `${number(h.watts)} W` }), detail: tr('Ton record, {watts} W de mieux', { watts: number(h.gainW) }) };
    case 'recent':
      return { title: tr('{label} : {value}', { label: BEST_TITLE[h.window], value: `${number(h.watts)} W` }), detail: tr('Ton meilleur depuis 90 jours') };
    case 'loop':
      return { title: tr('{course} bouclé', { course: courseName(h.courseId) ?? tr('Parcours') }), detail: tr('Pour la première fois') };
    case 'blocks':
      return { title: tr('Tous les blocs tenus'), detail: trn(h.total, '{n} effort sur {total}', '{n} efforts sur {total}', { n: number(h.total), total: number(h.total) }) };
    case 'distanceMark':
      return { title: tr('Plus de {km} km au carnet', { km: number(h.markKm) }), detail: tr('{distance} depuis ta première sortie', { distance: km(h.totalM) }) };
    case 'longest':
      return { title: tr('Ta plus longue sortie'), detail: km(h.distanceM) };
    case 'week':
      return { title: tr('{nth} sortie de la semaine', { nth: nth(h.rides) }), detail: tr('{time} en selle depuis lundi', { time: duration(h.movingS) }) };
    case 'ridden':
      return { title: tr('{distance} de plus au carnet', { distance: km(h.distanceM) }), detail: tr('{distance} au total', { distance: km(h.totalM) }) };
  }
}

export const levelTitle = (level: Level, up: boolean) => (up ? tr('Nouveau niveau : {level} !', { level: level.level }) : tr('Niveau {level}', { level: level.level }));

export function toNext(level: Level): string {
  const left = level.span - level.into;
  return trn(left, '{n} point avant le niveau {level}', '{n} points avant le niveau {level}', { n: number(left), level: level.level + 1 });
}

/** Une sortie dans la liste : son nom, puis le jour, la durée, la distance et ce qu'elle a eu de particulier. */
export function rideLine(s: ScoredRide, courseName: CourseName): { title: string; detail: string } {
  const { ride } = s;
  const day = new Date(ride.startMs).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });
  const feat = s.gains.some((g) => g.kind === 'record')
    ? tr('record')
    : s.gains.some((g) => g.kind === 'loop')
      ? tr('parcours bouclé')
      : s.gains.some((g) => g.kind === 'together')
        ? tr('à plusieurs')
        : undefined;
  return {
    title: ride.workouts[0]?.name ?? courseName(ride.courseId) ?? tr('Sortie libre'),
    detail: [day.charAt(0).toUpperCase() + day.slice(1), duration(ride.movingS), km(ride.distanceM), feat].filter(Boolean).join(' · '),
  };
}

export const kilometres = km;
