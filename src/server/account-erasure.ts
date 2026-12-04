/**
 * Effacer un compte : prévenir au mieux les services qui ont donné un accès, puis supprimer l'utilisateur et, avec lui,
 * tout ce qui s'y rattache. L'effacement a lieu même si un service ne répond pas : son nom est rendu, pour dire au
 * coureur où retirer l'accès lui-même. Demandé par le coureur (`POST /api/account/delete`) ou par le passage de nuit
 * après un retrait côté Strava (src/server/strava-revocation.ts).
 */
import { revokeToken, type ClientConfig, type Fetch } from '../infra/export/strava/api';
import { ACCOUNT_DELETE_PATH, ACCOUNT_REMOVED_PATH, type AccountDeleted, type AccountRemoved, type LinkedService } from '../shared/protocol/account-removal';
import { cookie, SESSION_COOKIE, type AccountStore, type createAccounts } from './accounts';

export { ACCOUNT_DELETE_PATH, ACCOUNT_REMOVED_PATH, type LinkedService } from '../shared/protocol/account-removal';

export interface LinkedAccess {
  service: LinkedService;
  /** Retire chez le service l'accès donné à Ma Moulinette ; sans accès, ne fait rien. Lève si le service n'a pas été prévenu. */
  revoke(userId: string): Promise<void>;
}

export type Erase = (userId: string) => Promise<{ notNotified: LinkedService[] }>;

export function createAccountErasure(store: Pick<AccountStore, 'deleteUser'>, linked: LinkedAccess[]): Erase {
  return async (userId) => {
    const results = await Promise.allSettled(linked.map((l) => l.revoke(userId)));
    const notNotified = linked.filter((_, i) => results[i]!.status === 'rejected').map((l) => l.service);
    await store.deleteUser(userId);
    return { notNotified };
  };
}

export function stravaAccess(
  store: Pick<AccountStore, 'loadStravaTokens'>,
  cfg: Partial<ClientConfig>,
  f: Fetch = (...a) => fetch(...a),
): LinkedAccess {
  return {
    service: 'strava',
    async revoke(userId) {
      const tokens = await store.loadStravaTokens(userId);
      if (!tokens) return;
      if (!cfg.clientId || !cfg.clientSecret) throw new Error('Strava non configuré');
      await revokeToken({ clientId: cfg.clientId, clientSecret: cfg.clientSecret }, tokens.refreshToken, f);
    },
  };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

/** L'adresse par laquelle le coureur efface son compte : même origine, en-tête anti-CSRF et session. */
export function createAccountDeletion(accounts: Pick<ReturnType<typeof createAccounts>, 'userOf' | 'mutating'>, erase: Erase) {
  return async (req: Request): Promise<Response | undefined> => {
    if (new URL(req.url).pathname !== ACCOUNT_DELETE_PATH) return undefined;
    if (!accounts.mutating(req)) return json({ error: 'forbidden' }, 403);
    const user = await accounts.userOf(req);
    if (!user) return json({ error: 'not_signed_in' }, 401);
    const { notNotified } = await erase(user.id);
    const body: AccountDeleted = { deleted: true, notNotified };
    return json(body, 200, { 'set-cookie': cookie(SESSION_COOKIE, '', 0) });
  };
}

/**
 * « Ce compte a-t-il été supprimé ? » : un appareil qui porte les données d'un compte le demande quand un autre s'y
 * connecte, pour ne pas effacer ce qui n'existe plus que chez lui. Réservé à un coureur connecté ; l'identifiant d'un
 * compte est tiré au hasard, il ne se devine pas.
 */
export function createRemovedAccounts(accounts: Pick<ReturnType<typeof createAccounts>, 'userOf'>, store: Pick<AccountStore, 'hasUser'>) {
  return async (req: Request): Promise<Response | undefined> => {
    const url = new URL(req.url);
    if (url.pathname !== ACCOUNT_REMOVED_PATH) return undefined;
    if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
    if (!(await accounts.userOf(req))) return json({ error: 'not_signed_in' }, 401);
    const id = url.searchParams.get('id');
    if (!id || id.length > 64) return json({ error: 'invalid_id' }, 400);
    const body: AccountRemoved = { removed: !(await store.hasUser(id)) };
    return json(body);
  };
}
