import { decimalMark } from '../../shared/i18n/tr';
import { DEFAULT_RIDER } from './physics';

/** Bornes des réglages du coureur : la fiche les impose à la saisie, la synchronisation à la réception. */
export const MASS_LIMITS = { min: 30, max: 200 } as const;
export const FTP_LIMITS = { min: 50, max: 600 } as const;
/** FTP supposée tant que le coureur n'a pas donné la sienne. */
export const DEFAULT_FTP_W = 200;
/** Allure au seuil du coureur à pied, en s/km : de 2:30 (élite) à 10:00 (marche rapide). Ici, et non avec la course : le lancement en a besoin. */
export const THRESHOLD_PACE_LIMITS = { min: 150, max: 600 } as const;
/** Coefficient de correction de la distance en course, posé par l'étalonnage de fin de course : ±20 %, au-delà la mesure est fausse. Ici : le lancement en a besoin. */
export const RUN_CALIBRATION_LIMITS = { min: 0.8, max: 1.2 } as const;
/** Supposée tant que le coureur n'a pas donné la sienne : 5:00 /km. */
export const DEFAULT_THRESHOLD_PACE_S_PER_KM = 300;

/** Rapport puissance / masse, à la française : « 2,95 ». */
export const wattsPerKg = (ftpW: number, massKg: number): string => decimalMark((ftpW / massKg).toFixed(2));

/** Ramène une saisie dans les bornes, arrondie ; une saisie illisible redonne `fallback`. */
export function clampValue(raw: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

/** FTP utilisable : celle saisie si elle est plausible, sinon la FTP par défaut. */
export const normalizeFtp = (w: number): number => (w >= FTP_LIMITS.min ? w : DEFAULT_FTP_W);

/** Masse utilisable : celle saisie si elle est plausible, sinon la masse du coureur par défaut. */
export const normalizeMass = (kg: number): number => (kg >= MASS_LIMITS.min ? kg : DEFAULT_RIDER.massKg);
