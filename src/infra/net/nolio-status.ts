import { integrationError } from './integration-error';

export interface NolioStatus {
  /** Le serveur a les identifiants de l'application Nolio : sans eux, la connexion n'a pas lieu d'être proposée. */
  configured: boolean;
  connected: boolean;
}

/** Seul morceau de Nolio chargé au lancement (menu du compte, bouton d'envoi de la sortie) : le reste est à la demande (net/nolio.ts). */
export async function nolioStatus(): Promise<NolioStatus> {
  const response = await fetch('/api/integrations/nolio/status', { credentials: 'same-origin' });
  const payload = await response.json().catch(() => ({})) as NolioStatus & { error?: string };
  if (!response.ok) throw integrationError(payload.error, response.status, 'Nolio');
  return payload;
}
