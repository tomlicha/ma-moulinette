/** Demande au Worker d'effacer le compte de la session. Chargé avec la fenêtre « Mes données », pas au lancement. */
import { ACCOUNT_DELETE_PATH, type LinkedService } from '../../shared/protocol/account-removal';
import { CSRF_HEADER } from '../../shared/protocol/csrf';

export type { LinkedService } from '../../shared/protocol/account-removal';

export async function deleteAccount(f: typeof fetch = fetch): Promise<{ notNotified: LinkedService[] }> {
  const res = await f(ACCOUNT_DELETE_PATH, { method: 'POST', credentials: 'same-origin', headers: { [CSRF_HEADER]: '1' } });
  const body = (await res.json().catch(() => ({}))) as { deleted?: boolean; notNotified?: LinkedService[]; error?: string };
  // Seule une confirmation explicite vaut effacement : une page ou un cache qui répondrait 200 ne suffit pas.
  if (!res.ok || body.deleted !== true) throw new Error(body.error ?? `HTTP ${res.status}`);
  return { notNotified: Array.isArray(body.notNotified) ? body.notNotified : [] };
}
