import { LAST_RIDE_PATH, type LastRideMeta, type SavedRide } from '../../domain/progress/last-ride';
import { CSRF_HEADER } from '../../shared/protocol/csrf';
import { toBase64 } from '../../shared/util/base64';

/** Ce que la sauvegarde demande au serveur (src/server/last-ride.ts) : le vrai passe par `fetch`, un faux suffit aux tests. */
export interface LastRideApi {
  /** `refused` : le serveur n'en voudra jamais. Tout autre échec est levé : on réessaiera. */
  save(ride: SavedRide): Promise<'done' | 'refused'>;
  meta(): Promise<LastRideMeta | undefined>;
  fit(): Promise<Uint8Array | undefined>;
}

const REFUSED = [400, 413, 422];

export function createLastRideApi(f: typeof fetch = (...a) => fetch(...a)): LastRideApi {
  const get = (path: string) => f(path, { credentials: 'same-origin' });
  return {
    async save({ fit, ...meta }) {
      const res = await f(LAST_RIDE_PATH, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', [CSRF_HEADER]: '1' },
        body: JSON.stringify({ ...meta, fit: toBase64(fit) }),
      });
      if (res.ok) return 'done';
      if (REFUSED.includes(res.status)) return 'refused';
      throw new Error(`HTTP ${res.status}`);
    },
    async meta() {
      const res = await get(LAST_RIDE_PATH);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { ride } = (await res.json()) as { ride?: LastRideMeta | null };
      return ride ?? undefined;
    },
    async fit() {
      const res = await get(`${LAST_RIDE_PATH}/fit`);
      if (res.status === 404) return undefined;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}
