import { integrationError } from './integration-error';

export interface IntervalsStatus {
  /** Le serveur a la clé de chiffrement : sans elle, la connexion n'a pas lieu d'être proposée. */
  configured: boolean;
  connected: boolean;
}

/** Seul morceau d'intervals.icu chargé au lancement (menu du compte, bouton d'envoi de la sortie) : le reste est à la demande (net/intervals.ts). */
export async function intervalsStatus(): Promise<IntervalsStatus> {
  const response = await fetch('/api/integrations/intervals/status', { credentials: 'same-origin' });
  const payload = await response.json().catch(() => ({})) as IntervalsStatus & { error?: string };
  if (!response.ok) throw integrationError(payload.error, response.status, 'intervals.icu');
  return payload;
}
