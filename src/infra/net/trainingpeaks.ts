import { CSRF_HEADER } from '../../shared/protocol/csrf';
import type { MappedTrainingPeaksWorkout } from '../integrations/trainingpeaks/types';

const ROOT = '/api/integrations/trainingpeaks/';
const headers = { 'content-type': 'application/json', [CSRF_HEADER]: '1' };
async function request<T>(route: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
  const response = await fetch(ROOT + route, {
    method, credentials: 'same-origin',
    ...(method === 'POST' ? { headers, body: JSON.stringify(body ?? {}) } : {}),
  });
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? `HTTP ${response.status}`);
  return payload;
}
export const trainingPeaksStatus = () => request<{ connected: boolean }>('status', 'GET');
export const connectTrainingPeaks = (username: string, password: string) => request<{ connected: true }>('connect', 'POST', { username, password });
export const disconnectTrainingPeaks = () => request<{ connected: false }>('disconnect', 'POST');
export const importTrainingPeaksWorkouts = (startDate: string, endDate: string) =>
  request<{ workouts: MappedTrainingPeaksWorkout[]; errors: string[] }>('workouts', 'POST', { startDate, endDate });
