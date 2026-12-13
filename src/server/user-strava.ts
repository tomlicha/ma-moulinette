/**
 * Envoi des sorties sur le compte Strava du coureur connecté : la passerelle (src/infra/export/strava/relay.ts) travaille sur
 * les jetons obtenus à la connexion. Sans compte, rien à envoyer : la page ne propose que l'export FIT. Un accès Strava
 * à renouveler passe par la connexion des comptes, dans une fenêtre qui se referme seule.
 */
import { createStravaRelay, freshStravaTokens, PREFIX, type RelayOptions, type TokenStore } from '../infra/export/strava/relay';
import { fetchAthleteSex } from '../infra/export/strava/api';
import { hintOf, keptTokens, type createAccounts } from './accounts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export function createUserStrava(
  accounts: ReturnType<typeof createAccounts>,
  cfg: Pick<RelayOptions, 'clientId' | 'clientSecret' | 'fetch' | 'now' | 'sleep'>,
) {
  return async function handle(req: Request): Promise<Response | undefined> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith(PREFIX)) return undefined;
    const route = url.pathname.slice(PREFIX.length);
    const user = await accounts.userOf(req);
    if (!user) return route === 'status' ? json({ configured: false, connected: false, signedOut: true }) : json({ error: 'not_signed_in' }, 401);
    if (route === 'login' || route === 'callback') {
      if (!accounts.mutating(req)) return json({ error: 'forbidden' }, 403);
      return json({ url: `${accounts.originOf(req)}/api/auth/login?popup=1` });
    }
    const store: TokenStore = {
      load: () => accounts.store.loadStravaTokens(user.id),
      save: (t) => accounts.store.saveStravaTokens(user.id, t && keptTokens(t)),
    };
    if (route === 'figure-hint') {
      // Le personnage à proposer d'après le profil Strava (docs/design/compte.md) ; « déjà répondu » : plus rien à proposer.
      if (req.method === 'POST') {
        if (!accounts.mutating(req)) return json({ error: 'forbidden' }, 403);
        await accounts.store.setFigureHint(user.id, 'none');
        return json({ ok: true });
      }
      let hint = await accounts.store.figureHint(user.id);
      if (hint === null) {
        // Compte ouvert avant la proposition : son profil est lu une fois. Strava muet ou en erreur : la question reste ouverte.
        try {
          const f = cfg.fetch ?? ((...a) => fetch(...a));
          const now = cfg.now ?? (() => Math.floor(Date.now() / 1000));
          const config = cfg.clientId && cfg.clientSecret ? { clientId: cfg.clientId, clientSecret: cfg.clientSecret } : undefined;
          const tokens = await freshStravaTokens(store, config, f, now);
          if (tokens) {
            hint = hintOf(await fetchAthleteSex(tokens.accessToken, f));
            await accounts.store.setFigureHint(user.id, hint);
          }
        } catch {
          // la prochaine ouverture redemande
        }
      }
      return json({ figure: hint === 'f' ? 'f' : null });
    }
    const relay = createStravaRelay({ ...cfg, store });
    return relay(req);
  };
}
