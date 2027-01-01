import { tr } from '../shared/i18n/tr';
import { HR_SOURCE_NAME, hrZoneOf, hrZonesBySport, isHrOrigin, type HrScale, type HrSource, type HrSport, type HrZones, type HrZonesBySport } from '../domain/hr/hr-zones';
import type { HrZonesResult } from '../infra/net/hr-zones';
import type { KeyValueStore } from '../shared/util/key-value-store';

export const HR_ZONES_KEY = 'mamoulinette.hrZones';

const DAY_MS = 86_400_000;
/** Strava interdit de garder ses données plus de 7 jours (API Policy 6.2). */
export const STRAVA_ZONES_MAX_AGE_MS = 7 * DAY_MS;
/** Relues bien avant : elles ne disparaissent qu'après une semaine entière sans pouvoir l'être. */
export const STRAVA_ZONES_REFRESH_AGE_MS = DAY_MS;

/** Les sports dont l'échelle vient de Strava, et quand elle y a été lue. Reste après leur effacement : on les relira. */
interface FromStrava {
  readAt: number;
  sports: HrSport[];
}

export interface HeartRateZonesDeps {
  store: KeyValueStore;
  fetch: (source: HrSource) => Promise<HrZonesResult>;
  log: (message: string) => void;
  /** Millisecondes epoch. */
  now: () => number;
}

const sportsOf = (zones: HrZonesBySport): HrSport[] => (['bike', 'run'] as const).filter((sport) => zones[sport]);

function readFromStrava(raw: unknown): FromStrava | undefined {
  const r = (raw as { strava?: { readAt?: unknown; sports?: unknown } } | null)?.strava;
  if (!r || typeof r.readAt !== 'number' || !Number.isFinite(r.readAt) || !Array.isArray(r.sports)) return undefined;
  const sports = r.sports.filter((s): s is HrSport => s === 'bike' || s === 'run');
  return sports.length ? { readAt: r.readAt, sports } : undefined;
}

/**
 * Les zones cardiaques importées d'une plateforme, gardées sur l'appareil. Un import remplace le précédent ; il n'efface
 * rien s'il échoue. Celles venues de Strava sont relues chez lui (`refresh`) et effacées au bout de 7 jours sans l'avoir
 * été. Un stockage bloqué n'est pas une erreur : elles valent alors pour la session.
 */
export class HeartRateZones {
  private zones?: HrZones;
  private strava?: FromStrava;

  constructor(private readonly deps: HeartRateZonesDeps) {
    try {
      const raw = JSON.parse(deps.store.getItem(HR_ZONES_KEY) ?? 'null') as { source?: unknown } | null;
      const scales = hrZonesBySport(raw);
      if (scales && isHrOrigin(raw?.source)) this.zones = { ...scales, source: raw.source };
      // Gardées avant cette règle, sans date de lecture : tenues pour périmées.
      this.strava = readFromStrava(raw) ?? (this.zones?.source === 'strava' ? { readAt: 0, sports: sportsOf(this.zones) } : undefined);
    } catch {
      // stockage bloqué ou contenu illisible : pas de zones
    }
    this.expire();
  }

  current(): HrZones | undefined {
    this.expire();
    return this.zones;
  }

  /** « Z3 » pour ce battement dans ce sport ; `undefined` sans zones pour lui. */
  label(bpm: number, sport: HrSport): string | undefined {
    const scale = this.current()?.[sport];
    return scale ? `Z${hrZoneOf(bpm, scale)}` : undefined;
  }

  async import(source: HrSource): Promise<HrZonesResult> {
    const result = await this.deps.fetch(source);
    if (result.ok) {
      this.zones = { ...result.zones, source };
      this.strava = source === 'strava' ? { readAt: this.deps.now(), sports: sportsOf(result.zones) } : undefined;
      this.keep();
    }
    this.deps.log(`zones cardiaques ${HR_SOURCE_NAME[source]} : ${result.ok ? tr('importées') : result.reason}`);
    return result;
  }

  /**
   * Relit chez Strava les zones qui en viennent, si leur lecture date de plus d'un jour. Sans effet pour les autres.
   * Rend `true` quand les zones en place ont été relues.
   */
  async refresh(): Promise<boolean> {
    this.expire();
    const asked = this.strava;
    if (!asked || this.deps.now() - asked.readAt < STRAVA_ZONES_REFRESH_AGE_MS) return false;
    const result = await this.deps.fetch('strava');
    // Remplacées ou effacées pendant la lecture : la réponse ne les concerne plus.
    if (this.strava !== asked) return false;
    if (!result.ok) {
      this.expire();
      // Strava n'en a plus : elles partent aussitôt. Accès refusé et zones déjà périmées : on n'insiste plus.
      const gone = result.reason === 'empty' || (result.reason === 'authorize' && !asked.sports.some((s) => this.zones?.[s]));
      if (gone) this.drop(asked.sports);
      this.deps.log(`zones cardiaques Strava : relecture impossible (${result.reason})`);
      return false;
    }
    const kept = this.without(asked.sports);
    const read: HrZonesBySport = Object.fromEntries(asked.sports.flatMap((s) => (result.zones[s] ? [[s, result.zones[s]]] : [])));
    this.zones = { source: kept?.source ?? this.zones?.source ?? 'strava', ...kept, ...read };
    this.strava = { readAt: this.deps.now(), sports: asked.sports };
    this.keep();
    this.deps.log('zones cardiaques Strava : relues');
    return true;
  }

  /** Les zones d'un sport saisies à la main (`undefined` : aucune) ; celles de l'autre restent. */
  set(sport: HrSport, scale: HrScale | undefined): void {
    this.expire();
    const kept = hrZonesBySport({ bike: this.zones?.bike, run: this.zones?.run, [sport]: scale });
    this.zones = kept ? { source: 'manual', ...kept } : undefined;
    // Ce sport est désormais celui du coureur : seul l'autre peut encore venir de Strava.
    const sports = this.strava?.sports.filter((s) => s !== sport) ?? [];
    this.strava = sports.length ? { readAt: this.strava!.readAt, sports } : undefined;
    this.keep();
  }

  clear(): void {
    this.zones = undefined;
    this.strava = undefined;
    this.keep();
  }

  /** Les zones en place sans ces sports ; `undefined` s'il n'en reste aucune. */
  private without(sports: HrSport[]): HrZones | undefined {
    if (!this.zones) return undefined;
    const left = { ...this.zones };
    for (const sport of sports) delete left[sport];
    return left.bike || left.run ? left : undefined;
  }

  /** Strava n'a plus ces zones, ou n'en donne plus l'accès : elles partent, et on cesse de les demander. */
  private drop(sports: HrSport[]): void {
    this.zones = this.without(sports);
    this.strava = undefined;
    this.keep();
  }

  private expire(): void {
    const from = this.strava;
    if (!from || this.deps.now() - from.readAt <= STRAVA_ZONES_MAX_AGE_MS || !from.sports.some((s) => this.zones?.[s])) return;
    this.zones = this.without(from.sports);
    this.keep();
    this.deps.log('zones cardiaques Strava : effacées, lues il y a plus de 7 jours');
  }

  private keep(): void {
    try {
      if (this.zones || this.strava) this.deps.store.setItem(HR_ZONES_KEY, JSON.stringify({ ...this.zones, ...(this.strava ? { strava: this.strava } : {}) }));
      else this.deps.store.removeItem(HR_ZONES_KEY);
    } catch {
      // stockage bloqué : les zones valent pour la session
    }
  }
}
