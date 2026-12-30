/** Les classements des segments et l'envoi des temps (src/server/segments.ts) : le protocole et le client. */
import type { SegmentBoard } from '../../domain/segments/boards';
import type { JerseyKind } from '../../domain/segments/jerseys';
import type { EffortUpload } from '../../domain/segments/upload';
import { CSRF_HEADER } from '../../shared/protocol/csrf';

/** `GET ?ids=a,b` : classements, avec les passages ; sans `ids` : tous les segments courus, sans passages. */
export const SEGMENTS_PATH = '/api/segments';
export const EFFORTS_PATH = '/api/segments/efforts';
export const SEGMENTS_LIMITS = { perRequest: 20, perUser: 20_000, requestChars: 100_000 } as const;

export interface SegmentsResponse {
  me: string;
  boards: SegmentBoard[];
  /** Le maillot de record que je porte en ce moment. */
  jersey?: JerseyKind;
}

export interface EffortsResponse {
  /** Rangs de chaque effort gardé ; `dayRank` 0 : il a plus de 24 h. */
  accepted: { id: string; dayRank: number; allRank: number }[];
  rejected: string[];
}

const call = (f: typeof fetch | undefined): typeof fetch => f ?? ((...a) => fetch(...a));

/** Les classements ; rien pour un visiteur ou sans réseau (le chrono s'affiche quand même). */
export async function fetchBoards(ids?: readonly string[], f?: typeof fetch): Promise<SegmentsResponse | undefined> {
  try {
    const res = await call(f)(ids ? `${SEGMENTS_PATH}?ids=${ids.join(',')}` : SEGMENTS_PATH, { credentials: 'same-origin' });
    return res.ok ? ((await res.json()) as SegmentsResponse) : undefined;
  } catch {
    return undefined;
  }
}

/** Envoie des temps. Rien : à réessayer. Une demande que le serveur ne prendra jamais : tout est refusé, rien ne reste coincé. */
export async function sendEfforts(efforts: EffortUpload[], f?: typeof fetch): Promise<EffortsResponse | undefined> {
  try {
    const res = await call(f)(EFFORTS_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', [CSRF_HEADER]: '1' },
      body: JSON.stringify({ efforts }),
    });
    if (res.status === 400 || res.status === 413) return { accepted: [], rejected: efforts.map((e) => e.id) };
    return res.ok ? ((await res.json()) as EffortsResponse) : undefined;
  } catch {
    return undefined;
  }
}
