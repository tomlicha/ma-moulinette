/**
 * Le personnage proposé d'après le profil Strava (src/server/user-strava.ts, `figure-hint`). Chargé à part, après la
 * connexion : il ne pèse pas sur le lancement.
 */
import { CSRF_HEADER } from '../../shared/protocol/csrf';

const URL = '/api/strava/figure-hint';

/** `f` si Strava suggère le personnage féminin ; `null` sinon, ou si le serveur ne répond pas. */
export async function fetchFigureHint(f: typeof fetch = fetch): Promise<'f' | null> {
  try {
    const res = await f(URL, { credentials: 'same-origin' });
    if (!res.ok) return null;
    return ((await res.json()) as { figure?: unknown }).figure === 'f' ? 'f' : null;
  } catch {
    return null;
  }
}

/** La question est close : le serveur ne la reposera plus. */
export async function dismissFigureHint(f: typeof fetch = fetch): Promise<void> {
  const res = await f(URL, { method: 'POST', credentials: 'same-origin', headers: { [CSRF_HEADER]: '1' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}
