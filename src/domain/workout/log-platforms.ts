/**
 * Les carnets d'entraînement qui reçoivent la sortie terminée (récapitulatif et menu Enregistrement), à côté de Strava.
 * Une séance importée de l'un d'eux y revient par ce chemin, pas par le renvoi de séance (app/plan-return.ts).
 */
export const LOG_PLATFORMS = ['intervals', 'nolio'] as const;

export type LogPlatformId = (typeof LOG_PLATFORMS)[number];

export const LOG_PLATFORM_LABEL: Record<LogPlatformId, string> = { intervals: 'intervals.icu', nolio: 'Nolio' };

export const isLogPlatform = (id: string): id is LogPlatformId => (LOG_PLATFORMS as readonly string[]).includes(id);
