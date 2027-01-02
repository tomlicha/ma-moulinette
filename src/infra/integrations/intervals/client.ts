import { tr } from '../../../shared/i18n/tr';
import type { IntervalsClientOptions, IntervalsCredential, IntervalsRecord, IntervalsUploadResult } from './types.ts';

export const INTERVALS_API = 'https://intervals.icu/api/v1';
export const INTERVALS_SITE = 'https://intervals.icu';

export class IntervalsAuthenticationError extends Error {
  /** 401 : l'accès n'existe plus ; 403 : il ne couvre pas cette demande. */
  constructor(message: string, readonly status: number = 401) { super(message); }
}
export class IntervalsHttpError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** Authentification basique : l'identifiant est le mot littéral `API_KEY`, le mot de passe est la clé. */
export const basicAuth = (apiKey: string) => `Basic ${btoa(`API_KEY:${apiKey}`)}`;

const isRecord = (v: unknown): v is IntervalsRecord => v !== null && typeof v === 'object' && !Array.isArray(v);

const authorization = (c: IntervalsCredential) => ('accessToken' in c ? `Bearer ${c.accessToken}` : basicAuth(c.apiKey));

/** Client minimal d'intervals.icu. `0` désigne l'athlète du jeton (ou de la clé) : le cycliste n'a pas à donner son identifiant. */
export class IntervalsClient {
  private readonly f: typeof fetch;
  private readonly base: string;

  constructor(private readonly options: IntervalsClientOptions) {
    this.f = options.fetch ?? ((input, init) => fetch(input, init));
    this.base = options.baseUrl ?? INTERVALS_API;
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await this.f(`${this.base}${path}`, { ...init, headers: { authorization: authorization(this.options.credential), accept: 'application/json', ...(init.headers as Record<string, string> | undefined) } });
    if (res.status === 401 || res.status === 403) throw new IntervalsAuthenticationError(tr('Accès intervals.icu refusé'), res.status);
    if (!res.ok) throw new IntervalsHttpError(tr('intervals.icu a répondu HTTP {status}', { status: res.status }), res.status);
    return res;
  }

  /** Retire l'application du compte intervals.icu du cycliste (jeton OAuth seulement). */
  async disconnectApp(): Promise<void> {
    await this.call('/disconnect-app', { method: 'DELETE' });
  }

  /** Réglages par sport (zones, seuils). Demande `SETTINGS:READ`. */
  async listSportSettings(): Promise<IntervalsRecord[]> {
    const body: unknown = await (await this.call('/athlete/0/sport-settings')).json().catch(() => undefined);
    if (!Array.isArray(body)) throw new IntervalsHttpError(tr('Réponse intervals.icu non reconnue'), 502);
    return body.filter(isRecord);
  }

  /** Séances du calendrier (catégorie WORKOUT) entre deux dates incluses, AAAA-MM-JJ. */
  async listWorkouts(oldest: string, newest: string): Promise<IntervalsRecord[]> {
    const q = new URLSearchParams({ oldest, newest, category: 'WORKOUT' });
    const body: unknown = await (await this.call(`/athlete/0/events?${q}`)).json().catch(() => undefined);
    if (!Array.isArray(body)) throw new IntervalsHttpError(tr('Réponse intervals.icu non reconnue'), 502);
    return body.filter(isRecord).filter((e) => e.category === undefined || e.category === 'WORKOUT');
  }

  /** Place une séance (texte au format d'intervals.icu) au calendrier, à la date donnée. */
  async createWorkout(input: { date: string; name: string; description: string }): Promise<{ id?: string }> {
    const res = await this.call('/athlete/0/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ category: 'WORKOUT', type: 'Ride', start_date_local: `${input.date}T00:00:00`, name: input.name, description: input.description }),
    });
    const body: unknown = await res.json().catch(() => undefined);
    const id = isRecord(body) ? body.id : undefined;
    return id === undefined ? {} : { id: String(id) };
  }

  /** Dépose un fichier FIT. Réponse observée sur un vrai compte : { icu_athlete_id, id, activities: [{ id }] }. */
  async uploadActivity(fit: Uint8Array, meta: { name: string; externalId: string }): Promise<IntervalsUploadResult> {
    const form = new FormData();
    form.set('file', new Blob([fit as BlobPart], { type: 'application/octet-stream' }), `${meta.externalId}.fit`);
    const q = new URLSearchParams({ name: meta.name, external_id: meta.externalId });
    const res = await this.call(`/athlete/0/activities?${q}`, { method: 'POST', body: form });
    const body: unknown = await res.json().catch(() => undefined);
    type Ref = { id?: string | number; activities?: Ref[] };
    const ref = (Array.isArray(body) ? body[0] : body) as Ref | undefined;
    const id = ref?.id ?? ref?.activities?.[0]?.id;
    return { created: res.status === 201, ...(id === undefined ? {} : { activityId: String(id) }) };
  }
}
