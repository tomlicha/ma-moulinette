import { locale, tr, trn } from '../../shared/i18n/tr';
import type { Highlight } from '../../domain/progress/highlights';
import type { Level } from '../../domain/progress/level';
import type { BestPower } from '../../domain/progress/ride-entry';
import type { Gain, ScoredRide } from '../../domain/progress/score';

/** Les mots de la progression : ce que les écrans disent des gains, des faits marquants et des niveaux. */

/** Le nom d'un parcours d'après son identifiant. */
export type CourseName = (id: string) => string | undefined;

export const number = (x: number, digits = 0) => x.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
const km = (m: number) => `${number(m / 1000, m < 100_000 ? 1 : 0)} km`;
export const plural = (n: number, one: string, many = `${one}s`) => `${number(n)} ${n > 1 ? many : one}`;
/** La monnaie de la boutique, gagnée en roulant. */
export const dropsLabel = (n: number) => trn(n, '{n} goutte', '{n} gouttes', { n: number(n) });
/** Les gouttes d'une sortie au récapitulatif ; rien pour zéro. */
export const dropsEarned = (n: number) => (n > 0 ? `+${dropsLabel(n)}` : undefined);

export function duration(seconds: number): string {
  const min = Math.round(seconds / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

export const WINDOW_LABEL: Record<keyof BestPower, string> = { s5: '5 secondes', s60: '1 minute', s300: '5 minutes', s1200: '20 minutes' };
const BEST_TITLE: Record<keyof BestPower, string> = { s5: 'Meilleur 5 secondes', s60: 'Meilleure minute', s300: 'Meilleur 5 minutes', s1200: 'Meilleur 20 minutes' };

const GAIN_LABEL: Record<Gain['kind'], string> = {
  effort: 'Effort',
  planned: 'Séance faite le jour prévu',
  blocks: 'Tous les blocs tenus',
  record: 'Record personnel',
  loop: 'Parcours bouclé la première fois',
  together: 'Dix minutes à plusieurs',
  challenge: 'Défi découvert',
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
      return { title: `${BEST_TITLE[h.window]} : ${number(h.watts)} W`, detail: `Ton record, ${number(h.gainW)} W de mieux` };
    case 'recent':
      return { title: `${BEST_TITLE[h.window]} : ${number(h.watts)} W`, detail: 'Ton meilleur depuis 90 jours' };
    case 'loop':
      return { title: `${courseName(h.courseId) ?? 'Parcours'} bouclé`, detail: 'Pour la première fois' };
    case 'blocks':
      return { title: 'Tous les blocs tenus', detail: `${plural(h.total, 'effort')} sur ${number(h.total)}` };
    case 'distanceMark':
      return { title: `Plus de ${number(h.markKm)} km au carnet`, detail: `${km(h.totalM)} depuis ta première sortie` };
    case 'longest':
      return { title: 'Ta plus longue sortie', detail: km(h.distanceM) };
    case 'week':
      return { title: `${h.rides}ᵉ sortie de la semaine`, detail: `${duration(h.movingS)} en selle depuis lundi` };
    case 'ridden':
      return { title: `${km(h.distanceM)} de plus au carnet`, detail: `${km(h.totalM)} au total` };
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
    ? 'record'
    : s.gains.some((g) => g.kind === 'loop')
      ? 'parcours bouclé'
      : s.gains.some((g) => g.kind === 'together')
        ? 'à plusieurs'
        : undefined;
  return {
    title: ride.workouts[0]?.name ?? courseName(ride.courseId) ?? 'Sortie libre',
    detail: [day.charAt(0).toUpperCase() + day.slice(1), duration(ride.movingS), km(ride.distanceM), feat].filter(Boolean).join(' · '),
  };
}

export const kilometres = km;
