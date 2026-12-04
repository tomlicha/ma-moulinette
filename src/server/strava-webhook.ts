/**
 * Notifications de Strava (« webhook », https://developers.strava.com/docs/webhooks/). Une seule est retenue : l'athlète
 * a retiré l'accès de Ma Moulinette. Strava ne signe pas ses envois : l'adresse porte un secret, et le signalement est
 * vérifié auprès de Strava avant d'agir (src/server/strava-revocation.ts). Abonnement : tools/strava-webhook.mjs.
 *
 * Strava attend une réponse en moins de deux secondes : la vérification se poursuit après elle (`defer`).
 */
import { safeEqual } from './accounts';
import type { createStravaRevocations } from './strava-revocation';

export const STRAVA_WEBHOOK_PREFIX = '/api/strava-webhook/';
/** Plus court, le secret se devinerait : l'adresse reste fermée. */
export const WEBHOOK_SECRET_MIN = 16;

export interface StravaWebhookOptions {
  /** `STRAVA_WEBHOOK_SECRET` : dernier segment de l'adresse et jeton de vérification de l'abonnement. */
  secret?: string;
  revocations: Pick<ReturnType<typeof createStravaRevocations>, 'report' | 'check'>;
  /** Laisse un travail se finir après la réponse (`ctx.waitUntil` du Worker). */
  defer: (work: Promise<unknown>) => void;
}

interface StravaEvent {
  object_type?: unknown;
  owner_id?: unknown;
  updates?: { authorized?: unknown };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export function createStravaWebhook({ secret, revocations, defer }: StravaWebhookOptions) {
  return async (req: Request): Promise<Response | undefined> => {
    const url = new URL(req.url);
    if (!url.pathname.startsWith(STRAVA_WEBHOOK_PREFIX)) return undefined;
    if (!secret || secret.length < WEBHOOK_SECRET_MIN || !safeEqual(url.pathname.slice(STRAVA_WEBHOOK_PREFIX.length), secret)) {
      return json({ error: 'not_found' }, 404);
    }

    if (req.method === 'GET') {
      // Strava vérifie l'adresse au moment où l'abonnement est créé.
      const challenge = url.searchParams.get('hub.challenge');
      const token = url.searchParams.get('hub.verify_token') ?? '';
      if (url.searchParams.get('hub.mode') !== 'subscribe' || !challenge || !safeEqual(token, secret)) return json({ error: 'forbidden' }, 403);
      return json({ 'hub.challenge': challenge });
    }
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

    const event = (await req.json().catch(() => undefined)) as StravaEvent | undefined;
    if (event?.object_type === 'athlete' && String(event.updates?.authorized) === 'false' && event.owner_id) {
      const userId = await revocations.report(String(event.owner_id));
      if (userId) defer(revocations.check(userId).catch((e) => console.error('retrait Strava à revérifier', e)));
    }
    // Tout le reste (activités, changements de profil) ne nous concerne pas : accusé de réception, sans suite.
    return json({});
  };
}
