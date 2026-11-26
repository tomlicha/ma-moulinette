import { CSRF_HEADER } from '../../shared/protocol/csrf';
import type { Workout } from '../../domain/workout/model';
import { integrationError } from './integration-error';
import { intervalsStatus, type IntervalsStatus } from './intervals-status';
import type { MappedIntervalsWorkout } from '../integrations/intervals/types';

const ROOT = '/api/integrations/intervals/';
const headers = { 'content-type': 'application/json', [CSRF_HEADER]: '1' };
const SERVICE = 'intervals.icu';

export interface IntervalsSent { sent: true; eventId?: string; date: string; notes: string[] }
export interface IntervalsUploaded { created: boolean; activityId?: string; activityUrl?: string }

async function request<T>(route: string, method: 'GET' | 'POST', init: { body?: BodyInit; json?: unknown; query?: string } = {}): Promise<T> {
  const response = await fetch(ROOT + route + (init.query ?? ''), {
    method, credentials: 'same-origin',
    ...(method === 'POST'
      ? init.body !== undefined ? { headers: { [CSRF_HEADER]: '1' }, body: init.body } : { headers, body: JSON.stringify(init.json ?? {}) }
      : {}),
  });
  const payload = await response.json().catch(() => ({})) as T & { error?: string; message?: string };
  if (!response.ok) throw payload.message ? new Error(payload.message) : integrationError(payload.error, response.status, SERVICE);
  return payload;
}

export { intervalsStatus, type IntervalsStatus };
/** Adresse à ouvrir dans le navigateur : le Worker y renvoie vers l'autorisation d'intervals.icu. */
export const intervalsLoginUrl = () => `${ROOT}login`;
export const disconnectIntervals = () => request<{ connected: false; notified: boolean }>('disconnect', 'POST');
export const importIntervalsWorkouts = (startDate: string, endDate: string) =>
  request<{ workouts: MappedIntervalsWorkout[]; errors: string[] }>('workouts', 'POST', { json: { startDate, endDate } });
/** `date` : AAAA-MM-JJ, jour du calendrier intervals.icu où la séance est placée. */
export const sendToIntervals = (input: { workout: Workout; date: string }) => request<IntervalsSent>('send', 'POST', { json: input });
export const uploadToIntervals = (fit: Uint8Array, meta: { name: string; externalId: string }) =>
  request<IntervalsUploaded>('upload', 'POST', { body: fit as BodyInit, query: `?${new URLSearchParams(meta)}` });
