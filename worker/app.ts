/**
 * Worker de l'application (Cloudflare) : sert le site statique et, devant lui, les adresses /api/* :
 * comptes (connexion Strava), données du coureur synchronisées entre ses appareils, salle temps réel (Durable Object)
 * et envoi des sorties sur le compte Strava de chacun.
 * Toute requête passe par ce code (`run_worker_first` de wrangler.app.toml) : worker/front-door.ts sert le site et renvoie
 * `www` vers le domaine nu et l'ancienne adresse vers la nouvelle (session comprise) ; seul /api/* atteint la suite. /assets/* : voir worker/assets-guard.ts (un fichier absent reçoit
 * un 404, pas la page d'accueil).
 * Secrets à créer avec `npx wrangler secret put -c wrangler.app.toml` : STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET,
 * GARMIN_CLIENT_ID, GARMIN_CLIENT_SECRET, GARMIN_ENCRYPTION_KEY (docs/integrations/garmin.md), INTERVALS_CLIENT_SECRET,
 * INTERVALS_ENCRYPTION_KEY (docs/integrations/intervals.md), STRAVA_ENCRYPTION_KEY (chiffre les jetons Strava en base), STRAVA_WEBHOOK_SECRET (docs/integrations.md, « Retrait de l'accès »),
 * NOLIO_CLIENT_ID, NOLIO_CLIENT_SECRET, NOLIO_ENCRYPTION_KEY,
 * NOLIO_WEBHOOK_SECRET (docs/integrations/nolio.md).
 */
import { networkSignature, PROTOCOL_VERSION } from '../src/infra/net/protocol.ts';
import { createAccounts } from '../src/server/accounts.ts';
import { createFriends } from '../src/server/friends.ts';
import { createEvents } from '../src/server/events.ts';
import { createD1EventStore } from './event-store.ts';
import { createSync } from '../src/server/sync.ts';
import { createRides } from '../src/server/rides.ts';
import { createD1RideStore } from './ride-store.ts';
import { createSegments } from '../src/server/segments.ts';
import { createD1SegmentStore } from './segment-store.ts';
import { createLastRide } from '../src/server/last-ride.ts';
import { createD1LastRideStore } from './last-ride-store.ts';
import { createUserStrava } from '../src/server/user-strava.ts';
import { createAccountDeletion, createAccountErasure, stravaAccess } from '../src/server/account-erasure.ts';
import { createStravaRevocations } from '../src/server/strava-revocation.ts';
import { createStravaWebhook } from '../src/server/strava-webhook.ts';
import { createD1RevocationStore } from './revocation-store.ts';
import { createFinalSurge } from '../src/server/final-surge.ts';
import { createD1FinalSurgeStore } from './final-surge-store.ts';
import { createGarmin } from '../src/server/garmin.ts';
import { createD1GarminStore } from './garmin-store.ts';
import { createTrainingPeaks } from '../src/server/trainingpeaks.ts';
import { createD1TrainingPeaksStore } from './trainingpeaks-store.ts';
import { createIntervals } from '../src/server/intervals.ts';
import { createD1IntervalsStore } from './intervals-store.ts';
import { createNolio } from '../src/server/nolio.ts';
import { createD1NolioStore } from './nolio-store.ts';
import { CLOSE_NAME_PENDING, CLOSE_OUTDATED, CLOSE_SIGNED_OUT } from '../src/server/room.ts';
import { WORLDS } from '../src/domain/course/courses/worlds.ts';
import { WORLD_PATH } from '../src/infra/net/world-client.ts';
import type { AssetFetcher } from './assets-guard.ts';
import { frontDoor, NEW_ORIGIN } from './front-door.ts';
import { inRequestLanguage } from './language.ts';
import { createD1AccountStore } from './account-store.ts';
import { createD1FriendStore } from './friend-store.ts';
import { createD1SyncStore } from './sync-store.ts';
import type { D1Database } from './d1-store.ts';
import type { CfWebSocket } from './world-room.ts';

export { WorldRoom } from './world-room.ts';

interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(req: Request): Promise<Response> };
}

interface Env {
  DB: D1Database;
  WORLD: DurableObjectNamespaceLike;
  /** Le site statique (dist/), servi par Cloudflare ; liaison `binding` du bloc [assets] de wrangler.app.toml. */
  ASSETS: AssetFetcher;
  STRAVA_CLIENT_ID?: string;
  STRAVA_CLIENT_SECRET?: string;
  /** Clé maître (32 caractères au moins) qui chiffre les jetons Strava avant D1. Une fois posée, ne plus la changer. */
  STRAVA_ENCRYPTION_KEY?: string;
  /** Secret de l'adresse du webhook Strava (16 caractères au moins) ; absent, elle reste fermée. */
  STRAVA_WEBHOOK_SECRET?: string;
  FINAL_SURGE_ENCRYPTION_KEY?: string;
  TRAINING_PEAKS_ENCRYPTION_KEY?: string;
  INTERVALS_CLIENT_ID?: string;
  INTERVALS_CLIENT_SECRET?: string;
  /** Clé maître (32 caractères au moins) qui chiffre le jeton intervals.icu avant D1. */
  INTERVALS_ENCRYPTION_KEY?: string;
  NOLIO_CLIENT_ID?: string;
  NOLIO_CLIENT_SECRET?: string;
  /** Clé maître (32 caractères au moins) qui chiffre les jetons Nolio avant D1. */
  NOLIO_ENCRYPTION_KEY?: string;
  /** Secret de signature des notifications de Nolio (`whsec_…`, tools/nolio/webhook.mjs). */
  NOLIO_WEBHOOK_SECRET?: string;
  GARMIN_CLIENT_ID?: string;
  GARMIN_CLIENT_SECRET?: string;
  /** Clé maître (32 caractères au moins) qui chiffre les jetons Garmin avant D1. */
  GARMIN_ENCRYPTION_KEY?: string;
  /** Origine publique, quand elle diffère de celle des requêtes (serveur de dev Vite devant `wrangler dev`). */
  PUBLIC_ORIGIN?: string;
  /** « 1 » : connexion par simple nom, sans Strava. Seulement dans `.dev.vars`, jamais en ligne. */
  DEV_LOGIN?: string;
  /** Code (16 caractères au moins) du compte de démonstration pour la vérification App Store. Absent : fermé. */
  DEMO_LOGIN_CODE?: string;
}

const SIGNATURE = networkSignature(WORLDS);

declare const WebSocketPair: { new (): { 0: CfWebSocket; 1: CfWebSocket & { accept(): void } } };

/** Accepte la connexion pour la refermer aussitôt avec un code lisible : un navigateur ne voit pas le statut HTTP d'un refus. */
function refuse(code: number, reason: string): Response {
  const pair = new WebSocketPair();
  pair[1].accept();
  pair[1].close(code, reason);
  return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
}

/** Comptes, services reliés et effacement : les mêmes objets pour les requêtes et pour le passage de chaque nuit. */
function accountServices(env: Env, devLogin: boolean) {
  const store = createD1AccountStore(env.DB, { tokenSecret: env.STRAVA_ENCRYPTION_KEY });
  const strava = { clientId: env.STRAVA_CLIENT_ID, clientSecret: env.STRAVA_CLIENT_SECRET };
  const accounts = createAccounts({ store, ...strava, publicOrigin: env.PUBLIC_ORIGIN || undefined, devLogin, demoCode: env.DEMO_LOGIN_CODE });
  const intervals = createIntervals(accounts, createD1IntervalsStore(env.DB), { clientId: env.INTERVALS_CLIENT_ID, clientSecret: env.INTERVALS_CLIENT_SECRET, secret: env.INTERVALS_ENCRYPTION_KEY });
  const garmin = createGarmin(accounts, createD1GarminStore(env.DB), { clientId: env.GARMIN_CLIENT_ID, clientSecret: env.GARMIN_CLIENT_SECRET, secret: env.GARMIN_ENCRYPTION_KEY });
  const nolio = createNolio(accounts, createD1NolioStore(env.DB), {
    clientId: env.NOLIO_CLIENT_ID, clientSecret: env.NOLIO_CLIENT_SECRET, secret: env.NOLIO_ENCRYPTION_KEY,
    webhookSecret: env.NOLIO_WEBHOOK_SECRET, workouts: createD1SyncStore(env.DB),
  });
  // Un service qui garde un accès à retirer chez lui s'ajoute à cette liste.
  const erase = createAccountErasure(store, [
    stravaAccess(store, strava),
    { service: 'garmin', revoke: garmin.release },
    { service: 'intervals', revoke: intervals.release },
    { service: 'nolio', revoke: nolio.release },
  ]);
  const revocations = createStravaRevocations({ accounts: store, revocations: createD1RevocationStore(env.DB), ...strava, erase });
  return { store, strava, accounts, intervals, nolio, garmin, erase, revocations };
}

async function answer(req: Request, env: Env, ctx: { waitUntil(work: Promise<unknown>): void }): Promise<Response> {
  const url = new URL(req.url);
  // Avant de construire les services de comptes : un fichier du site n'en a pas besoin.
  const front = frontDoor(req, env.ASSETS, (visit) => createAccounts({ store: createD1AccountStore(env.DB) }).moveSession(visit, NEW_ORIGIN));
  if (front) return front;
  const { accounts, strava, intervals, nolio, garmin, erase, revocations } = accountServices(env, env.DEV_LOGIN === '1');

  if (url.pathname === WORLD_PATH) {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('websocket attendu', { status: 426 });
    if (!accounts.sameOrigin(req)) return new Response('origine refusée', { status: 403 });
    if (url.searchParams.get('v') !== String(PROTOCOL_VERSION) || url.searchParams.get('sig') !== String(SIGNATURE)) {
      return refuse(CLOSE_OUTDATED, 'version');
    }
    const user = await accounts.resolveUser(req);
    if (!user) return refuse(CLOSE_SIGNED_OUT, 'connexion requise');
    if (!user.nameConfirmed) return refuse(CLOSE_NAME_PENDING, 'nom à valider');
    // Le compte de démonstration n'entre pas dans la salle : personne ne le voit.
    if (user.demo) return refuse(CLOSE_SIGNED_OUT, 'compte de démonstration');
    const headers = new Headers(req.headers);
    headers.set('x-mm-user-id', user.id);
    headers.set('x-mm-user-name', encodeURIComponent(user.displayName));
    const room = env.WORLD.get(env.WORLD.idFromName('col-des-erables'));
    return room.fetch(new Request(req.url, { method: req.method, headers }));
  }

  const auth = await accounts.handle(req);
  if (auth) return auth;

  const webhook = await createStravaWebhook({ secret: env.STRAVA_WEBHOOK_SECRET, revocations, defer: (work) => ctx.waitUntil(work) })(req);
  if (webhook) return webhook;

  const removal = await createAccountDeletion(accounts, erase)(req);
  if (removal) return removal;

  const finalSurge = createFinalSurge(accounts, createD1FinalSurgeStore(env.DB), env.FINAL_SURGE_ENCRYPTION_KEY);
  const finalSurgeResponse = await finalSurge(req);
  if (finalSurgeResponse) return finalSurgeResponse;

  const trainingPeaks = createTrainingPeaks(accounts, createD1TrainingPeaksStore(env.DB), env.TRAINING_PEAKS_ENCRYPTION_KEY);
  const trainingPeaksResponse = await trainingPeaks(req);
  if (trainingPeaksResponse) return trainingPeaksResponse;

  const intervalsResponse = await intervals(req);
  if (intervalsResponse) return intervalsResponse;

  const nolioResponse = await nolio(req);
  if (nolioResponse) return nolioResponse;

  const garminResponse = await garmin(req);
  if (garminResponse) return garminResponse;

  const synced = await createSync(accounts, createD1SyncStore(env.DB))(req);
  if (synced) return synced;

  const ridden = await createRides(accounts, createD1RideStore(env.DB))(req);
  if (ridden) return ridden;

  const segments = await createSegments(accounts, createD1SegmentStore(env.DB))(req);
  if (segments) return segments;

  const lastRide = await createLastRide(accounts, createD1LastRideStore(env.DB))(req);
  if (lastRide) return lastRide;

  const friends = await createFriends(accounts, createD1FriendStore(env.DB))(req);
  if (friends) return friends;

  const events = await createEvents(accounts, createD1EventStore(env.DB))(req);
  if (events) return events;

  return (await createUserStrava(accounts, strava)(req)) ?? new Response('not found', { status: 404 });
}

export default {
  fetch: (req: Request, env: Env, ctx: { waitUntil(work: Promise<unknown>): void }): Promise<Response> => inRequestLanguage(req, () => answer(req, env, ctx)),

  /** Passage de chaque nuit (déclencheur `crons` de wrangler.app.toml) : sessions expirées, jetons à chiffrer, accès Strava retirés. */
  async scheduled(_event: unknown, env: Env): Promise<void> {
    const { store, revocations } = accountServices(env, false);
    await store.purgeSessions(Math.floor(Date.now() / 1000));
    await revocations.sweep();
    // Les jetons écrits en clair avant la clé (un coureur actif les réécrit de lui-même). En dernier : une clé refusée
    // ne prive pas la nuit du reste.
    await store.sealStravaTokens(200);
  },
};
