/**
 * Les notifications de Nolio (`POST /api/integrations/nolio/webhook`) : une seule nous intéresse, `access.ended`, qui dit
 * que le cycliste n'est plus joignable (accès retiré, compte Nolio supprimé) et qu'il faut effacer ce qu'on tient de lui.
 * Nolio n'a pas de session chez nous : sa signature (`Webhook-Signature: t=…,v1=…`, HMAC-SHA256 de « t.corps ») fait foi.
 */
import { safeEqual } from './accounts.ts';

/** Âge au-delà duquel une signature est refusée : tolérance conseillée par Nolio. */
const TOLERANCE_S = 300;
const MAX_BODY_CHARS = 16 * 1024;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const encode = (s: string) => new TextEncoder().encode(s);

export async function signNolioBody(secret: string, timestampS: number, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encode(`${timestampS}.${body}`)));
  return `t=${timestampS},v1=${[...mac].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

async function signed(header: string, body: string, secret: string, nowS: number): Promise<boolean> {
  const t = Number(/(?:^|,)\s*t=(\d+)/.exec(header)?.[1]);
  if (!Number.isSafeInteger(t) || Math.abs(nowS - t) > TOLERANCE_S) return false;
  const expected = (await signNolioBody(secret, t, body)).split('v1=')[1]!;
  return header.split(',').some((part) => part.trim().startsWith('v1=') && safeEqual(part.trim().slice(3), expected));
}

export interface NolioWebhookDeps {
  /** Secret `whsec_…` donné par Nolio à la déclaration de l'adresse. Absent : la route répond « non configurée ». */
  secret?: string;
  now: () => number;
  /** Efface tout ce qu'on tient de cet utilisateur Nolio ; sans effet s'il n'y a plus rien. */
  forget(nolioUserId: string): Promise<void>;
}

export async function nolioWebhook(req: Request, deps: NolioWebhookDeps): Promise<Response> {
  if (!deps.secret) return json({ error: 'webhook_not_configured' }, 503);
  const body = await req.text();
  if (body.length > MAX_BODY_CHARS) return json({ error: 'too_large' }, 413);
  if (!await signed(req.headers.get('webhook-signature') ?? '', body, deps.secret, Math.floor(deps.now() / 1000))) return json({ error: 'invalid_signature' }, 401);
  let event: { type?: unknown; data?: { object?: { user?: unknown } } } | null;
  try { event = JSON.parse(body) as typeof event; }
  catch { return json({ error: 'invalid_json' }, 400); }
  const user = event?.data?.object?.user;
  // Un échec de l'effacement remonte (500) : Nolio renvoie la notification.
  if (event?.type === 'access.ended' && typeof user === 'string' && user) await deps.forget(user);
  return json({});
}
