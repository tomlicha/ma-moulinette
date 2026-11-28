import type { Measurement } from '../infra/sensors/types';
import type { LogFn } from '../shared/util/log';
import { POWER_STALE_MS } from './sensor-readings';

/** Au-delà de cette durée, une puissance nulle ou absente n'est plus un à-coup : on la signale. */
export const POWER_LOSS_MS = 10_000;
/** Épisodes signalés au plus par chargement de la page : un trainer qui recommence n'apprend plus rien. */
const MAX_EPISODES = 3;
/** Dernières trames de puissance jointes au signalement. */
const KEPT_FRAMES = 6;
/** Les sources de trames qui peuvent porter la puissance (libellés des abonnements, voir infra/sensors/ble). */
const POWER_SOURCES = new Set(['Cycling Power', 'Indoor Bike Data', 'FE-C']);

export interface PowerLossDeps {
  now: () => number;
  trainerConnected: () => boolean;
  /** Une sortie est en cours (hors pause faute de trainer) : le silence du trainer y est anormal. */
  riding: () => boolean;
  /** La dernière commande envoyée au trainer, et quand (même horloge que `now`). */
  lastCommand: () => { label: string; at: number } | undefined;
  hidden: () => boolean;
  log: LogFn;
  /** Envoie le journal sans attendre une erreur. */
  report: (why: string) => void;
}

type Kind = 'zero' | 'silence';

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/**
 * Le trainer reste connecté mais la puissance ne vient plus : soit il annonce 0 W alors que les manivelles tournent, soit
 * il n'envoie plus de puissance en pleine sortie. Le journal le dit, avec les trames brutes reçues : de quoi savoir si le
 * zéro vient du trainer ou de l'application. Puis il dit quand la puissance est revenue. Observe seulement, ne change rien.
 */
export class PowerLossDiagnostics {
  private cadence?: { rpm: number; at: number };
  private power?: { w: number; at: number };
  private frames: { label: string; data: string; at: number }[] = [];
  /** Début de l'anomalie en cours. */
  private since?: { kind: Kind; at: number };
  /** Début de l'épisode signalé, pas encore terminé. */
  private reportedSince?: number;
  private episodes = 0;

  constructor(private readonly deps: PowerLossDeps) {}

  frame(label: string, data: Uint8Array): void {
    if (!POWER_SOURCES.has(label)) return;
    this.frames.push({ label, data: hex(data), at: this.deps.now() });
    if (this.frames.length > KEPT_FRAMES) this.frames.shift();
  }

  measurement(m: Measurement): void {
    const at = this.deps.now();
    if (m.cadenceRpm !== undefined) this.cadence = { rpm: m.cadenceRpm, at };
    if (m.powerW === undefined) return;
    this.power = { w: m.powerW, at };
    if (m.powerW <= 0) return;
    this.since = undefined;
    if (this.reportedSince === undefined) return;
    this.deps.log(`puissance revenue après ${seconds(at - this.reportedSince)} : ${Math.round(m.powerW)} W`, 'info');
    this.reportedSince = undefined;
    this.deps.report('puissance revenue');
  }

  /** À appeler régulièrement : un silence ne se voit pas à l'arrivée d'une mesure. */
  check(): void {
    const now = this.deps.now();
    const kind = this.anomaly(now);
    if (!kind) {
      this.since = undefined;
      return;
    }
    if (this.since?.kind !== kind) this.since = { kind, at: kind === 'silence' ? this.power!.at : now };
    if (this.reportedSince !== undefined || this.episodes >= MAX_EPISODES || now - this.since.at < POWER_LOSS_MS) return;
    this.episodes++;
    this.reportedSince = this.since.at;
    this.deps.log(this.describe(this.since, now), 'error');
  }

  /** Liaison perdue ou retrouvée : rien d'avant ne la concerne. */
  reset(): void {
    this.cadence = this.power = this.since = this.reportedSince = undefined;
    this.frames = [];
  }

  private anomaly(now: number): Kind | undefined {
    if (!this.deps.trainerConnected() || !this.power) return undefined;
    // Plus aucune puissance depuis quelques secondes : un trainer à l'arrêt, lui, continue d'annoncer 0 W.
    if (now - this.power.at > POWER_STALE_MS) return this.deps.riding() ? 'silence' : undefined;
    const pedaling = !!this.cadence && this.cadence.rpm > 0 && now - this.cadence.at <= POWER_STALE_MS;
    return pedaling && this.power.w <= 0 ? 'zero' : undefined;
  }

  private describe(since: { kind: Kind; at: number }, now: number): string {
    const command = this.deps.lastCommand();
    return [
      since.kind === 'zero'
        ? `puissance perdue : 0 W depuis ${seconds(now - since.at)} alors que les manivelles tournent (${Math.round(this.cadence!.rpm)} tr/min)`
        : `puissance perdue : plus aucune puissance du trainer depuis ${seconds(now - since.at)}`,
      command ? `dernière commande « ${command.label} » il y a ${seconds(now - command.at)}` : 'aucune commande envoyée',
      `page ${this.deps.hidden() ? 'cachée' : 'visible'}`,
      `trames : ${this.frames.map((f) => `${f.label} [${f.data}] il y a ${seconds(now - f.at)}`).join(' ; ') || 'aucune'}`,
    ].join(', ');
  }
}
