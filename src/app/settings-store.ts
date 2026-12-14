import { DEFAULT_THRESHOLD_PACE_S_PER_KM, FTP_LIMITS, THRESHOLD_PACE_LIMITS, MASS_LIMITS, RUN_CALIBRATION_LIMITS } from '../domain/sim/rider-limits';
import { ALL_PROTOCOLS, type ControlProtocol } from '../infra/sensors/protocols/trainer-profiles';
import type { KeyValueStore } from '../shared/util/key-value-store';

/** Réglages numériques du coureur, ceux que la synchronisation avec le compte porte aussi. */
export type RiderSetting = 'ftp' | 'mass' | 'run-pace' | 'run-calibration';

/** Le sport dont on règle le matériel : vélo (home trainer) ou course à pied (tapis, capteur de foulée). */
export type Sport = 'bike' | 'run';

/**
 * Réglages gardés sur l'appareil : FTP, masse, protocole de pilotage du trainer, sport choisi.
 *
 * Une seule responsabilité : lire et écrire ces valeurs, avec leurs clés et leurs règles de validité. Elle ne touche ni
 * au DOM ni à la synchronisation. Un stockage bloqué (navigation privée) n'est jamais une erreur : la valeur vaut pour la session.
 */
export class SettingsStore {
  /** Clés de stockage : elles ne changent pas, les valeurs déjà gardées sur les appareils en dépendent. */
  static readonly KEYS: Record<RiderSetting | 'protocol' | 'sport', string> = {
    ftp: 'mamoulinette.ftp',
    mass: 'mamoulinette.mass',
    'run-pace': 'mamoulinette.runThresholdPace',
    'run-calibration': 'mamoulinette.runCalibration',
    protocol: 'mamoulinette.trainerProtocol',
    sport: 'mamoulinette.sport',
  };

  constructor(private readonly store: KeyValueStore) {}

  /** FTP gardée, si elle est plausible. */
  ftpW(): number | undefined {
    const v = this.number('ftp');
    return v !== undefined && v >= FTP_LIMITS.min ? v : undefined;
  }

  /** Masse gardée, si elle est dans les bornes. */
  massKg(): number | undefined {
    const v = this.number('mass');
    return v !== undefined && v >= MASS_LIMITS.min && v <= MASS_LIMITS.max ? v : undefined;
  }

  /** Allure au seuil du coureur à pied, en s/km : celle gardée si elle est plausible, sinon celle par défaut. */
  runPace(): number {
    const v = this.number('run-pace');
    return v !== undefined && v >= THRESHOLD_PACE_LIMITS.min && v <= THRESHOLD_PACE_LIMITS.max ? v : DEFAULT_THRESHOLD_PACE_S_PER_KM;
  }

  /**
   * Coefficient de correction de la distance en course, posé par l'étalonnage de fin de course : 1 (aucune correction)
   * tant qu'aucun coefficient plausible n'est gardé.
   */
  runCalibration(): number {
    const v = this.number('run-calibration');
    return v !== undefined && v >= RUN_CALIBRATION_LIMITS.min && v <= RUN_CALIBRATION_LIMITS.max ? v : 1;
  }

  /** Valeur brute telle que gardée (`null` : jamais réglée), pour la synchronisation. */
  raw(id: RiderSetting): string | null {
    try {
      return this.store.getItem(SettingsStore.KEYS[id]);
    } catch {
      return null;
    }
  }

  /** Garde le réglage (`undefined` : revient à la valeur par défaut). */
  save(id: RiderSetting, value: number | undefined): void {
    this.write(SettingsStore.KEYS[id], value === undefined ? undefined : String(value));
  }

  /** Protocole de pilotage imposé par le coureur ; `undefined` : choix automatique selon le modèle du trainer. */
  trainerProtocol(): ControlProtocol | undefined {
    try {
      const saved = this.store.getItem(SettingsStore.KEYS.protocol) as ControlProtocol | null;
      return saved && ALL_PROTOCOLS.includes(saved) ? saved : undefined;
    } catch {
      return undefined;
    }
  }

  saveTrainerProtocol(protocol: ControlProtocol | undefined): void {
    this.write(SettingsStore.KEYS.protocol, protocol);
  }

  /** Le sport choisi ; le vélo tant que rien n'a été choisi. */
  sport(): Sport {
    try {
      return this.store.getItem(SettingsStore.KEYS.sport) === 'run' ? 'run' : 'bike';
    } catch {
      return 'bike';
    }
  }

  saveSport(sport: Sport): void {
    this.write(SettingsStore.KEYS.sport, sport === 'bike' ? undefined : sport);
  }

  private number(id: RiderSetting): number | undefined {
    const raw = this.raw(id);
    if (raw === null) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  }

  private write(key: string, value: string | undefined): void {
    try {
      if (value === undefined) this.store.removeItem(key);
      else this.store.setItem(key, value);
    } catch {
      // stockage bloqué : préférence non mémorisée, sans conséquence
    }
  }
}
