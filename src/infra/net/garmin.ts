import { CSRF_HEADER } from '../../shared/protocol/csrf';
import type { Workout } from '../../domain/workout/model';
import { integrationError } from './integration-error';

const ROOT = '/api/garmin/';
const headers = { 'content-type': 'application/json', [CSRF_HEADER]: '1' };

export interface GarminStatus {
  /** Le serveur a les clés de l'application Garmin. */
  configured: boolean;
  connected: boolean;
  /** Le cycliste a laissé Garmin importer ses séances (sinon : reconnecter). */
  canSend: boolean;
}
export interface GarminSent { sent: true; workoutId: number | string; date?: string; notes: string[] }

async function request<T>(route: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
  const response = await fetch(ROOT + route, { method, credentials: 'same-origin', ...(method === 'POST' ? { headers, body: JSON.stringify(body ?? {}) } : {}) });
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!response.ok) throw payload.message ? new Error(payload.message) : integrationError(payload.error, response.status, 'Garmin Connect');
  return payload;
}

export const garminStatus = () => request<GarminStatus>('status', 'GET');
/** Adresse qui ouvre la connexion chez Garmin (dans une fenêtre : le retour la referme). */
export const garminLoginUrl = () => `${ROOT}login`;
export const disconnectGarmin = () => request<{ connected: false; notified: boolean }>('disconnect', 'POST');
export const sendToGarmin = (input: { workout: Workout; ftpW: number; date?: string }) => request<GarminSent>('send', 'POST', input);
