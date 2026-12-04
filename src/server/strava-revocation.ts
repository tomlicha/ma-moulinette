/**
 * Accès retiré par le coureur depuis Strava (signalé par le webhook, src/server/strava-webhook.ts). Les conditions de
 * l'API Strava demandent d'effacer sans tarder ce qui vient de Strava, au plus tard sous 30 jours. Le compte Ma Moulinette
 * ne s'ouvre qu'avec Strava : ses jetons et ses sessions partent aussitôt, le compte entier après un délai de grâce
 * pendant lequel une reconnexion le garde.
 *
 * Le signalement n'est pas signé par Strava : rien n'est fait sur sa seule foi. Strava est d'abord interrogé
 * (rafraîchissement du jeton) ; tant qu'il l'accepte, l'accès n'est pas retiré.
 */
import { refreshTokens, StravaError, type ClientConfig, type Fetch } from '../infra/export/strava/api';
import { keptTokens, type AccountStore } from './accounts';

/** Délai de grâce avant d'effacer le compte, en secondes. */
export const REVOCATION_GRACE_S = 7 * 24 * 3600;
/** Signalements examinés par passage : un Worker borne ses appels sortants. */
const SWEEP_LIMIT = 10;

export interface RevocationStore {
  /** Note un signalement ; un second pour le même compte garde la date du premier. */
  report(userId: string, at: number): Promise<void>;
  dismiss(userId: string): Promise<void>;
  /** Les signalements à examiner : les moins récemment examinés d'abord, puis les plus anciens. */
  due(limit: number): Promise<{ userId: string; reportedAt: number }[]>;
  /** Note l'examen d'un signalement : s'il reste, il repasse après les autres. */
  checked(userId: string, at: number): Promise<void>;
}

/** `authorized` : Strava accepte toujours l'accès ; `revoked` : il le refuse ; `unknown` : pas de réponse nette. */
export type AccessVerdict = 'authorized' | 'revoked' | 'unknown';

export interface RevocationOptions {
  accounts: AccountStore;
  revocations: RevocationStore;
  clientId?: string;
  clientSecret?: string;
  /** Efface le compte (src/server/account-erasure.ts). */
  erase: (userId: string) => Promise<unknown>;
  fetch?: Fetch;
  /** Secondes epoch. */
  now?: () => number;
}

export function createStravaRevocations(opts: RevocationOptions) {
  const { accounts, revocations } = opts;
  const f: Fetch = opts.fetch ?? ((...a) => fetch(...a));
  const now = opts.now ?? (() => Math.floor(Date.now() / 1000));
  const cfg: ClientConfig | undefined =
    opts.clientId && opts.clientSecret ? { clientId: opts.clientId, clientSecret: opts.clientSecret } : undefined;

  /** Demande à Strava si l'accès tient encore. Retiré : les jetons et les sessions du compte partent aussitôt. */
  async function check(userId: string): Promise<AccessVerdict> {
    const tokens = await accounts.loadStravaTokens(userId);
    if (tokens) {
      if (!cfg) return 'unknown';
      try {
        const next = await refreshTokens(cfg, tokens.refreshToken, f);
        await accounts.saveStravaTokens(userId, keptTokens({ ...next, athleteId: tokens.athleteId }));
        return 'authorized';
      } catch (e) {
        if (!(e instanceof StravaError && (e.status === 400 || e.status === 401))) return 'unknown';
        await accounts.saveStravaTokens(userId, undefined);
      }
    }
    // Sans jetons, Strava les a déjà refusés : la passerelle d'envoi les efface dans ce cas.
    await accounts.deleteSessionsOf(userId);
    return 'revoked';
  }

  /** Signalement reçu pour un athlète. Rend le compte concerné, s'il y en a un. */
  async function report(athleteId: string): Promise<string | undefined> {
    const user = await accounts.userByIdentity('strava', athleteId);
    if (!user) return undefined;
    await revocations.report(user.id, now());
    return user.id;
  }

  /** Passage de chaque nuit : écarte les fausses alertes et les reconnexions, efface les comptes dont le délai est écoulé. */
  async function sweep(): Promise<void> {
    for (const { userId, reportedAt } of await revocations.due(SWEEP_LIMIT)) {
      try {
        await revocations.checked(userId, now());
        const verdict = await check(userId);
        if (verdict === 'unknown') continue;
        if (verdict === 'revoked') {
          if (now() - reportedAt < REVOCATION_GRACE_S) continue;
          await opts.erase(userId);
        }
        await revocations.dismiss(userId);
      } catch (e) {
        console.error('retrait Strava non traité, repris au prochain passage', e);
      }
    }
  }

  return { check, report, sweep };
}
