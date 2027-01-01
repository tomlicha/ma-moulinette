/**
 * Une sortie dans le carnet (docs/design/carnet.md) : ce qu'on en garde pour la progression (points, niveaux, records,
 * défis), bien après le récapitulatif. Pas de fréquence cardiaque ni de trace seconde par seconde. Commun à la page et au
 * serveur, qui relisent une entrée avec les mêmes règles (`checkRideEntry`).
 */
export const RIDE_ENTRY_VERSION = 1;

/** Meilleures puissances moyennes tenues d'affilée, en W, sur 5 s, 1, 5 et 20 minutes. */
export const BEST_WINDOWS = { s5: 5, s60: 60, s300: 300, s1200: 1200 } as const;
export type BestPower = Partial<Record<keyof typeof BEST_WINDOWS, number>>;

export interface RideWorkout {
  name: string;
  /** Jour prévu de la séance planifiée, « AAAA-MM-JJ ». */
  plannedDay?: string;
  /** Menée jusqu'au bout du dernier palier. */
  completed: boolean;
  efforts?: { held: number; total: number };
}

/** Un passage d'un segment chronométré mené au bout (docs/design/segments.md). */
export interface RideSegment {
  id: string;
  ms: number;
}

export interface RideEntry {
  v: typeof RIDE_ENTRY_VERSION;
  id: string;
  startMs: number;
  endMs: number;
  /** Instant de la dernière écriture : entre deux appareils, la plus récente gagne. */
  updatedAt: number;
  /** Jour et minute du départ, à l'heure du cycliste. */
  day: string;
  startMinute: number;
  /** Secondes à rouler (pédalage ou roue libre), et parmi elles à pédaler. */
  movingS: number;
  pedalingS: number;
  distanceM: number;
  /** Dénivelé positif pédalé : ascenseurs et téléphérique exclus. */
  climbM: number;
  workKj: number;
  avgPowerW?: number;
  normalizedW?: number;
  /** Effort rapporté à la FTP : une heure à la FTP vaut 100. */
  load: number;
  ftpW: number;
  massKg: number;
  best: BestPower;
  maxSpeedKmh: number;
  /** Plus longue durée d'affilée au-dessus de 100 tours de pédale par minute, en s. */
  spinS: number;
  /** Secondes roulées en séance de groupe ou en suivant un coureur. */
  togetherS: number;
  /** Les comptes des coureurs avec qui on a roulé en groupe (absent : personne de connu). */
  companions?: string[];
  courseId: string;
  /** Routes parcourues de bout en bout, dans l'ordre : « > » dans leur sens de définition, « < » à contresens, puis leur id. */
  roads: string[];
  workouts: RideWorkout[];
  /** Temps des segments menés au bout, dans l'ordre (absent : aucun). */
  segments?: RideSegment[];
  /** Roulée, au moins en partie, avec le trainer simulé : elle ne compte pour rien. */
  simulated: boolean;
}

export const RIDE_LIMITS = {
  roads: 1500,
  companions: 64,
  workouts: 8,
  segments: 400,
  /** Temps admis d'un segment, en ms : d'une seconde à douze heures (comme `segments/upload.ts`). */
  segmentMs: { min: 1000, max: 43_200_000 },
  /** Taille d'une entrée écrite en JSON, au plus. */
  entryChars: 120_000,
  /** Puissance admise, en W : au-delà, c’est un capteur qui déraille. */
  powerW: 3000,
} as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length >= 1 && v.length <= max;
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ROAD = /^[<>][A-Za-z0-9_-]{1,64}$/;
/** Instants admis : de 2020 à 2100. */
const T_MIN = 1_577_000_000_000;
const T_MAX = 4_102_000_000_000;

function checkWorkout(raw: unknown): RideWorkout | undefined {
  if (!isObject(raw) || !isText(raw.name, 200) || typeof raw.completed !== 'boolean') return undefined;
  const { plannedDay, efforts } = raw;
  if (plannedDay !== undefined && !isDay(plannedDay)) return undefined;
  if (efforts !== undefined && !(isObject(efforts) && isNum(efforts.total, 0, 500) && isNum(efforts.held, 0, efforts.total))) return undefined;
  return {
    name: raw.name,
    completed: raw.completed,
    ...(plannedDay !== undefined ? { plannedDay } : {}),
    ...(isObject(efforts) ? { efforts: { held: efforts.held as number, total: efforts.total as number } } : {}),
  };
}

export const isRideSegment = (raw: unknown): raw is RideSegment =>
  isObject(raw) && typeof raw.id === 'string' && ID.test(raw.id) && isNum(raw.ms, RIDE_LIMITS.segmentMs.min, RIDE_LIMITS.segmentMs.max);

/** L'entrée telle qu'on la garde (champs connus seulement), ou `undefined` si elle est invalide. */
export function checkRideEntry(raw: unknown): RideEntry | undefined {
  if (!isObject(raw) || raw.v !== RIDE_ENTRY_VERSION) return undefined;
  const n = (k: string, min: number, max: number) => isNum(raw[k], min, max);
  const { id, day, courseId, simulated, roads, workouts } = raw;
  if (!isText(id, 64) || !ID.test(id)) return undefined;
  if (!n('startMs', T_MIN, T_MAX) || !n('endMs', raw.startMs as number, T_MAX) || !n('updatedAt', T_MIN, T_MAX)) return undefined;
  if (!isDay(day) || !n('startMinute', 0, 1439)) return undefined;
  if (!n('movingS', 0, 200_000) || !n('pedalingS', 0, 200_000) || !n('togetherS', 0, 200_000) || !n('spinS', 0, 200_000)) return undefined;
  if (!n('distanceM', 0, 3_000_000) || !n('climbM', 0, 60_000) || !n('workKj', 0, 100_000) || !n('load', 0, 5000)) return undefined;
  if (!n('ftpW', 30, 700) || !n('massKg', 20, 300) || !n('maxSpeedKmh', 0, 300)) return undefined;
  for (const k of ['avgPowerW', 'normalizedW']) if (raw[k] !== undefined && !n(k, 0, RIDE_LIMITS.powerW)) return undefined;
  if (typeof courseId !== 'string' || courseId.length > 64 || typeof simulated !== 'boolean' || !isObject(raw.best)) return undefined;
  const best: BestPower = {};
  for (const k of Object.keys(BEST_WINDOWS) as (keyof BestPower)[]) {
    const w = raw.best[k];
    if (w === undefined) continue;
    if (!isNum(w, 0, RIDE_LIMITS.powerW)) return undefined;
    best[k] = w;
  }
  if (!Array.isArray(roads) || roads.length > RIDE_LIMITS.roads || !roads.every((r) => typeof r === 'string' && ROAD.test(r))) return undefined;
  if (!Array.isArray(workouts) || workouts.length > RIDE_LIMITS.workouts) return undefined;
  const companions = raw.companions;
  if (companions !== undefined && (!Array.isArray(companions) || companions.length > RIDE_LIMITS.companions || !companions.every((c) => typeof c === 'string' && ID.test(c)))) return undefined;
  const segments = raw.segments;
  if (segments !== undefined && (!Array.isArray(segments) || segments.length > RIDE_LIMITS.segments || !segments.every(isRideSegment))) return undefined;
  const checked = workouts.map(checkWorkout);
  if (checked.includes(undefined)) return undefined;
  const num = (k: string) => raw[k] as number;
  const entry: RideEntry = {
    v: RIDE_ENTRY_VERSION,
    id,
    startMs: num('startMs'),
    endMs: num('endMs'),
    updatedAt: num('updatedAt'),
    day,
    startMinute: num('startMinute'),
    movingS: num('movingS'),
    pedalingS: num('pedalingS'),
    distanceM: num('distanceM'),
    climbM: num('climbM'),
    workKj: num('workKj'),
    ...(raw.avgPowerW !== undefined ? { avgPowerW: num('avgPowerW') } : {}),
    ...(raw.normalizedW !== undefined ? { normalizedW: num('normalizedW') } : {}),
    load: num('load'),
    ftpW: num('ftpW'),
    massKg: num('massKg'),
    best,
    maxSpeedKmh: num('maxSpeedKmh'),
    spinS: num('spinS'),
    togetherS: num('togetherS'),
    ...(companions?.length ? { companions: [...(companions as string[])] } : {}),
    courseId,
    roads: roads as string[],
    workouts: checked as RideWorkout[],
    ...(segments?.length ? { segments: (segments as RideSegment[]).map(({ id, ms }) => ({ id, ms })) } : {}),
    simulated,
  };
  return JSON.stringify(entry).length <= RIDE_LIMITS.entryChars ? entry : undefined;
}
