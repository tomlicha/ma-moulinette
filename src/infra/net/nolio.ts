import { CSRF_HEADER } from '../../shared/protocol/csrf';
import type { Workout } from '../../domain/workout/model';
import { integrationError } from './integration-error';
import { nolioStatus, type NolioStatus } from './nolio-status';
import type { MappedNolioWorkout } from '../integrations/nolio/types';

const ROOT = '/api/integrations/nolio/';
const headers = { 'content-type': 'application/json', [CSRF_HEADER]: '1' };
const SERVICE = 'Nolio';

export interface NolioSent { sent: true; eventId?: string; date: string; notes: string[] }
export interface NolioUploaded { created: boolean }

async function request<T>(route: string, init: { body?: BodyInit; json?: unknown; query?: string } = {}): Promise<T> {
  const response = await fetch(ROOT + route + (init.query ?? ''), {
    method: 'POST', credentials: 'same-origin',
    ...(init.body !== undefined ? { headers: { [CSRF_HEADER]: '1' }, body: init.body } : { headers, body: JSON.stringify(init.json ?? {}) }),
  });
  const payload = await response.json().catch(() => ({})) as T & { error?: string; message?: string };
  if (!response.ok) throw payload.message ? new Error(payload.message) : integrationError(payload.error, response.status, SERVICE);
  return payload;
}

export { nolioStatus, type NolioStatus };
/** Adresse à ouvrir dans le navigateur : le Worker y renvoie vers l'autorisation de Nolio. */
export const nolioLoginUrl = () => `${ROOT}login`;
export const disconnectNolio = () => request<{ connected: false; notified: boolean }>('disconnect');
export const importNolioWorkouts = (startDate: string, endDate: string) =>
  request<{ workouts: MappedNolioWorkout[]; errors: string[] }>('workouts', { json: { startDate, endDate } });
/** `date` : AAAA-MM-JJ, jour du calendrier Nolio où la séance est placée. */
export const sendToNolio = (input: { workout: Workout; date: string }) => request<NolioSent>('send', { json: input });
export const uploadToNolio = (fit: Uint8Array, meta: { name: string; externalId: string }) =>
  request<NolioUploaded>('upload', { body: fit as BodyInit, query: `?${new URLSearchParams(meta)}` });
