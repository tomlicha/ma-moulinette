import { CSRF_HEADER } from '../../shared/protocol/csrf';
import type { RideLog } from '../storage/ride-log';
import { RIDES_LIMITS, RIDES_PATH, type RidesRequest, type RidesResponse } from './rides-protocol';

/** Tours au plus par synchronisation (8 sorties envoyées, 50 reçues par tour). */
const MAX_ROUNDS = 100;

export interface RidesClientDeps {
  rides: RideLog;
  log: (message: string) => void;
  fetch?: typeof fetch;
}

/** Le carnet de l'appareil et celui du compte, mis d'accord à la connexion, après une sortie et au retour sur la page. */
export function createRidesClient(o: RidesClientDeps) {
  const f: typeof fetch = o.fetch ?? ((...a) => fetch(...a));
  let userId: string | undefined;
  let running: Promise<void> | undefined;
  let again = false;

  async function round(owner: string): Promise<boolean> {
    const sent = o.rides.pending(RIDES_LIMITS.sentPerRequest);
    const body: RidesRequest = { since: o.rides.rev, rides: sent };
    const res = await f(RIDES_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', [CSRF_HEADER]: '1' },
      body: JSON.stringify(body),
    });
    if (res.status === 401) throw new Error('session expirée');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const out = (await res.json()) as RidesResponse;
    if (userId !== owner || o.rides.owner !== owner) return false; // compte changé pendant l'envoi
    const received = o.rides.settle(sent, out);
    if (out.rejected.length) o.log(`carnet : ${out.rejected.length} sortie(s) refusée(s) par le serveur`);
    if (received) o.log(`carnet : ${received} sortie(s) reçue(s) du compte`);
    return out.more || o.rides.pending(1).length > 0;
  }

  async function run(owner: string): Promise<void> {
    try {
      for (let i = 0; i < MAX_ROUNDS && (await round(owner)); i++);
    } catch (e) {
      o.log(`carnet : synchronisation impossible (${e instanceof Error ? e.message : e})`);
    }
  }

  /** Synchronise maintenant (ou juste après la synchronisation en cours). */
  function now(): Promise<void> {
    if (!userId) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = run(userId).finally(() => {
      running = undefined;
      if (again) {
        again = false;
        return now();
      }
      return undefined;
    });
    return running;
  }

  return {
    /** Compte connecté (ou `undefined`) : mêmes règles que les réglages pour l'appareil d'un autre compte. */
    setUser(user: { id: string } | undefined, { adoptDevice = false } = {}): Promise<void> {
      userId = user?.id;
      if (!user) return Promise.resolve();
      const previous = o.rides.owner;
      if (previous === null || (previous !== user.id && adoptDevice)) o.rides.adopt(user.id);
      else if (previous !== user.id) o.rides.reset(user.id);
      return now();
    },
    now,
  };
}
