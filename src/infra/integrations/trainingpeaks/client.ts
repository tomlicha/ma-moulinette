import type { TrainingPeaksClientOptions, TrainingPeaksDateRange, TrainingPeaksRecord, TrainingPeaksSession } from './types.ts';

const API = 'https://tpapi.trainingpeaks.com';
export const AUTH_COOKIE = 'Production_tpAuth';

export class TrainingPeaksHttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'TrainingPeaksHttpError';
  }
}

export class TrainingPeaksAuthenticationError extends TrainingPeaksHttpError {
  constructor(message = 'La session TrainingPeaks a expiré ou n’est plus autorisée.') {
    super(message, 401);
    this.name = 'TrainingPeaksAuthenticationError';
  }
}

function assertIsoDate(value: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new TypeError(`${field} doit être une date AAAA-MM-JJ.`);
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new TypeError(`${field} doit être une date AAAA-MM-JJ valide.`);
  }
}

const asRecord = (value: unknown): TrainingPeaksRecord | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as TrainingPeaksRecord) : undefined;

/** Premier champ nommé `keys` trouvé en descendant dans l'objet (profondeur limitée) : la forme exacte des réponses n'est pas garantie. */
function findField(value: unknown, keys: string[], depth = 0): unknown {
  const record = asRecord(value);
  if (!record || depth > 4) return undefined;
  for (const key of keys) if (record[key] !== undefined && record[key] !== null) return record[key];
  for (const child of Object.values(record)) {
    const found = findField(child, keys, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

/**
 * Client en lecture seule des points d'accès que l'application web de TrainingPeaks utilise elle-même.
 * Non documentés, ils peuvent changer sans préavis : ne pas présenter cela comme une intégration officielle.
 * La garde des identifiants est l'affaire du module serveur.
 */
export class TrainingPeaksClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private session?: TrainingPeaksSession;

  constructor(private readonly options: TrainingPeaksClientOptions) {
    if (!options.authCookie.trim()) throw new TypeError('authCookie requis.');
    this.baseUrl = (options.baseUrl ?? API).replace(/\/+$/, '');
    this.fetchImpl = options.fetch ?? fetch;
  }

  /** Échange le cookie de session contre un jeton Bearer et l'identifiant de l'athlète. */
  async getSession(): Promise<TrainingPeaksSession> {
    if (this.session) return this.session;
    const cookie = { Cookie: `${AUTH_COOKIE}=${this.options.authCookie}` };
    const tokenPayload = await this.get('/users/v3/token', cookie);
    const token = findField(tokenPayload, ['access_token', 'accessToken']);
    if (typeof token !== 'string' || !token) throw new TrainingPeaksHttpError('Réponse de jeton TrainingPeaks non reconnue.', 200);
    const userPayload = await this.get('/users/v3/user', { Authorization: `Bearer ${token}` });
    // Réponse réelle : `user.athletes[0].athleteId` ; `user.personId` en repli (même valeur pour un athlète non coaché).
    const athletes = asRecord(userPayload)?.user && asRecord(asRecord(userPayload)!.user)?.athletes;
    const first = Array.isArray(athletes) ? asRecord(athletes[0]) : undefined;
    const athleteId = first?.athleteId ?? findField(userPayload, ['personId', 'athleteId']);
    if ((typeof athleteId !== 'number' && typeof athleteId !== 'string') || !String(athleteId).trim()) {
      throw new TrainingPeaksHttpError('Identifiant d’athlète TrainingPeaks introuvable.', 200);
    }
    this.session = { token, athleteId: String(athleteId) };
    return this.session;
  }

  /** Séances planifiées, structure d'intervalles comprise (champ `structure`), sur une plage de dates incluse. */
  async listWorkouts(range: TrainingPeaksDateRange): Promise<TrainingPeaksRecord[]> {
    assertIsoDate(range.startDate, 'startDate');
    assertIsoDate(range.endDate, 'endDate');
    if (range.startDate > range.endDate) throw new RangeError('startDate doit précéder endDate.');
    const { token, athleteId } = await this.getSession();
    const payload = await this.get(
      `/fitness/v6/athletes/${encodeURIComponent(athleteId)}/workouts/${range.startDate}/${range.endDate}`,
      { Authorization: `Bearer ${token}` },
    );
    const list = Array.isArray(payload) ? payload : findField(payload, ['workouts', 'items', 'data']);
    return (Array.isArray(list) ? list : []).map(asRecord).filter((item): item is TrainingPeaksRecord => Boolean(item));
  }

  private async get(path: string, headers: Record<string, string>): Promise<unknown> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, { method: 'GET', headers: { Accept: 'application/json', ...headers } });
    if (response.status === 401 || response.status === 403) throw new TrainingPeaksAuthenticationError();
    if (!response.ok) throw new TrainingPeaksHttpError(`TrainingPeaks a répondu HTTP ${response.status}.`, response.status);
    try {
      return await response.json();
    } catch {
      throw new TrainingPeaksHttpError('Réponse TrainingPeaks non JSON.', response.status);
    }
  }
}
