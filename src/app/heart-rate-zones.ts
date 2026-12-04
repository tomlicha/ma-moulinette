import { HR_SOURCE_NAME, hrZoneOf, hrZonesBySport, isHrOrigin, type HrScale, type HrSource, type HrSport, type HrZones } from '../domain/hr/hr-zones';
import type { HrZonesResult } from '../infra/net/hr-zones';
import type { KeyValueStore } from '../shared/util/key-value-store';

export const HR_ZONES_KEY = 'mamoulinette.hrZones';

export interface HeartRateZonesDeps {
  store: KeyValueStore;
  fetch: (source: HrSource) => Promise<HrZonesResult>;
  log: (message: string) => void;
}

/**
 * Les zones cardiaques importées d'une plateforme, gardées sur l'appareil. Un import remplace le précédent ; il n'efface
 * rien s'il échoue. Un stockage bloqué n'est pas une erreur : elles valent alors pour la session.
 */
export class HeartRateZones {
  private zones?: HrZones;

  constructor(private readonly deps: HeartRateZonesDeps) {
    try {
      const raw = JSON.parse(deps.store.getItem(HR_ZONES_KEY) ?? 'null') as { source?: unknown } | null;
      const scales = hrZonesBySport(raw);
      if (scales && isHrOrigin(raw?.source)) this.zones = { ...scales, source: raw.source };
    } catch {
      // stockage bloqué ou contenu illisible : pas de zones
    }
  }

  current(): HrZones | undefined {
    return this.zones;
  }

  /** « Z3 » pour ce battement dans ce sport ; `undefined` sans zones pour lui. */
  label(bpm: number, sport: HrSport): string | undefined {
    const scale = this.zones?.[sport];
    return scale ? `Z${hrZoneOf(bpm, scale)}` : undefined;
  }

  async import(source: HrSource): Promise<HrZonesResult> {
    const result = await this.deps.fetch(source);
    if (result.ok) {
      this.zones = { ...result.zones, source };
      this.keep();
    }
    this.deps.log(`zones cardiaques ${HR_SOURCE_NAME[source]} : ${result.ok ? 'importées' : result.reason}`);
    return result;
  }

  /** Les zones de course saisies à la main (`undefined` : aucune) ; celles du vélo restent. */
  setRun(scale: HrScale | undefined): void {
    const bike = this.zones?.bike;
    this.zones = scale || bike ? { source: 'manual', ...(bike ? { bike } : {}), ...(scale ? { run: scale } : {}) } : undefined;
    this.keep();
  }

  clear(): void {
    this.zones = undefined;
    this.keep();
  }

  private keep(): void {
    try {
      if (this.zones) this.deps.store.setItem(HR_ZONES_KEY, JSON.stringify(this.zones));
      else this.deps.store.removeItem(HR_ZONES_KEY);
    } catch {
      // stockage bloqué : les zones valent pour la session
    }
  }
}
