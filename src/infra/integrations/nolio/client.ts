import { tr } from '../../../shared/i18n/tr';
import type { NolioRecord, NolioSport } from './types.ts';

export const NOLIO_SITE = 'https://www.nolio.io';
export const NOLIO_API = `${NOLIO_SITE}/api/v2`;

const PAGE = 100;
const MAX_PAGES = 10;

export class NolioAuthenticationError extends Error {
  constructor() { super(tr('Accès Nolio refusé')); }
}
export class NolioHttpError extends Error {
  /** `code` : le code stable de Nolio (`validation_error`, `missing_scope`…) ; `fields` : les champs refusés. */
  constructor(message: string, readonly status: number, readonly code?: string, readonly fields: string[] = []) { super(message); }
}

const isRecord = (v: unknown): v is NolioRecord => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Client minimal de l'API v2 de Nolio, avec le jeton d'accès du cycliste. Les barres obliques finales sont obligatoires. */
export class NolioClient {
  private readonly f: typeof fetch;

  constructor(private readonly options: { accessToken: string; fetch?: typeof fetch }) {
    this.f = options.fetch ?? ((input, init) => fetch(input, init));
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await this.f(`${NOLIO_API}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${this.options.accessToken}`, accept: 'application/json', ...(init.headers as Record<string, string> | undefined) },
    });
    if (res.status === 401) throw new NolioAuthenticationError();
    if (!res.ok) {
      const body: unknown = await res.json().catch(() => undefined);
      const error = isRecord(body) && isRecord(body.error) ? body.error : {};
      throw new NolioHttpError(
        tr('Nolio a répondu HTTP {status}', { status: res.status }), res.status,
        typeof error.code === 'string' ? error.code : undefined,
        isRecord(error.fields) ? Object.keys(error.fields) : [],
      );
    }
    return res;
  }

  private async record(path: string, init?: RequestInit): Promise<NolioRecord> {
    const body: unknown = await (await this.call(path, init)).json().catch(() => undefined);
    if (!isRecord(body)) throw new NolioHttpError(tr('Réponse Nolio non reconnue'), 502);
    return body;
  }

  /** Toutes les pages d'une liste (curseur `starting_after`). */
  private async list(path: string, query: Record<string, string> = {}): Promise<NolioRecord[]> {
    const out: NolioRecord[] = [];
    let after: string | undefined;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const q = new URLSearchParams({ ...query, limit: String(PAGE), ...(after ? { starting_after: after } : {}) });
      const body = await this.record(`${path}?${q}`);
      if (!Array.isArray(body.data)) throw new NolioHttpError(tr('Réponse Nolio non reconnue'), 502);
      const rows = body.data.filter(isRecord);
      out.push(...rows);
      const last = rows.at(-1)?.id;
      if (body.has_more !== true || typeof last !== 'string') break;
      after = last;
    }
    return out;
  }

  /** L'identifiant (`usr_…`) du cycliste qui a autorisé l'application. */
  async me(): Promise<string> {
    const { id } = await this.record('/me/');
    if (typeof id !== 'string' || !id) throw new NolioHttpError(tr('Réponse Nolio non reconnue'), 502);
    return id;
  }

  /** Catalogue des sports : les identifiants (`spt_…`) que portent les séances. */
  async sports(): Promise<NolioSport[]> {
    return (await this.list('/sports/')).flatMap((r) =>
      typeof r.id === 'string' && typeof r.slug === 'string' ? [{ id: r.id, slug: r.slug, name: typeof r.name === 'string' ? r.name : r.slug }] : []);
  }

  /** Séances planifiées du cycliste entre deux dates incluses, AAAA-MM-JJ : sans leur contenu (voir `plannedTraining`). */
  plannedTrainings(from: string, to: string): Promise<NolioRecord[]> {
    return this.list('/planned/trainings/', { date_from: from, date_to: to });
  }

  /** Le détail d'une séance planifiée, avec ses étapes (`workout`). */
  plannedTraining(id: string): Promise<NolioRecord> {
    return this.record(`/planned/trainings/${encodeURIComponent(id)}/`);
  }

  async createPlannedTraining(input: { date: string; name: string; description?: string; sport: string; workout: unknown[] }): Promise<{ id?: string }> {
    const body = await this.record('/planned/trainings/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        date_start: input.date, name: input.name, sport: input.sport, workout: input.workout,
        ...(input.description ? { description: input.description } : {}),
      }),
    });
    return typeof body.id === 'string' ? { id: body.id } : {};
  }

  /** Dépose un fichier FIT (en base64). 202 : mis en file chez Nolio, importé plus tard ; Nolio n'écarte pas les doublons. */
  async importActivity(base64: string, title: string): Promise<void> {
    await this.call('/real/trainings/import/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ format: 'fit', data: base64, title }),
    });
  }
}
