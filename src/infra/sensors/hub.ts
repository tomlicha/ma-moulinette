import { Emitter } from './emitter';
import type { Measurement, SimulationParams, TrainerAdapter } from './types';

/** Au-delà de ce délai sans valeur cardio (ceinture ou relais du trainer), elle n'est plus jugée fraîche. */
const HR_FRESH_MS = 5000;
/** Au-delà de ce délai sans nouvelle valeur, un champ du trainer (puissance, cadence…) n'est plus republié. */
export const TRAINER_FRESH_MS = 3000;

type Field = Exclude<keyof Measurement, 't'>;
const FIELDS: readonly Field[] = ['powerW', 'cadenceRpm', 'speedKmh', 'distanceM', 'heartRateBpm'];

/** Source de mesures secondaire (ceinture cardio, capteur de foulée…) : seul le sous-ensemble utile du contrat. */
export interface MeasurementSource {
  on: TrainerAdapter['on'];
}

/**
 * Point d'entrée unique pour l'application : un trainer pilotable et des sources annexes,
 * fusionnés en un flux de mesures. La ceinture cardio prime sur le cardio relayé par le trainer.
 *
 * Chaque champ garde l'heure de sa dernière valeur : une mesure publiée ne contient que des champs frais.
 * Sans cela, la ceinture cardio, qui continue d'émettre, ferait passer pour récente la dernière puissance
 * d'un trainer qui s'est tu.
 */
export class SensorHub extends Emitter {
  private trainer?: TrainerAdapter;
  private latest: Partial<Record<Field, { v: number; t: number }>> = {};
  private hr?: { bpm: number; t: number };
  private command?: { label: string; at: number };
  private cadenceSensor?: MeasurementSource;
  private cadence?: { rpm: number; t: number };
  private trainerLive = false;
  private relaying = false;
  private readonly relayListeners: (() => void)[] = [];

  /** Le trainer connecté transmet-il le cardio (ceinture appairée à lui) ? */
  get trainerRelaysHeartRate(): boolean {
    return this.relaying;
  }

  /** Prévenu quand `trainerRelaysHeartRate` change. */
  onHeartRateRelay(listener: () => void): void {
    this.relayListeners.push(listener);
  }

  private setRelaying(relaying: boolean): void {
    if (relaying === this.relaying) return;
    this.relaying = relaying;
    for (const listener of this.relayListeners) listener();
  }

  constructor(private readonly now: () => number = () => performance.now()) {
    super();
  }

  /** La dernière commande envoyée au trainer, pour les diagnostics : quoi, et quand. */
  get lastCommand(): { label: string; at: number } | undefined {
    return this.command;
  }

  attachTrainer(t: TrainerAdapter) {
    this.trainer = t;
    this.latest = {};
    this.trainerLive = false;
    this.setRelaying(false);
    t.on('state', (state) => {
      if (this.trainer !== t) return;
      this.trainerLive = state === 'connected';
      if (this.trainerLive) return;
      delete this.latest.heartRateBpm;
      this.setRelaying(false);
    });
    t.on('measurement', (m) => {
      if (this.trainer !== t) return; // ancien trainer remplacé : ses trames éventuelles sont ignorées
      for (const k of FIELDS) {
        const v = m[k];
        if (v !== undefined) this.latest[k] = { v, t: m.t };
      }
      const heart = this.latest.heartRateBpm;
      this.setRelaying(!!heart && m.t - heart.t <= HR_FRESH_MS);
      this.publish(m.t);
    });
    t.on('log', (l, level) => this.emit('log', l, level));
    t.on('raw', (s, d) => this.emit('raw', s, d));
  }

  attachHeartRate(src: MeasurementSource) {
    src.on('measurement', (m) => {
      if (m.heartRateBpm === undefined) return;
      this.hr = { bpm: m.heartRateBpm, t: m.t };
      this.publish(m.t);
    });
    src.on('log', (l, level) => this.emit('log', l, level));
    src.on('raw', (s, d) => this.emit('raw', s, d));
  }

  /**
   * Le capteur de cadence du coureur : tant qu'il parle, sa cadence remplace celle du trainer. Sans trainer connecté, rien
   * n'en est publié : on ne roule pas avec un capteur seul, et il ne doit rien enregistrer.
   */
  attachCadence(src: MeasurementSource) {
    this.cadenceSensor = src;
    this.cadence = undefined;
    src.on('state', (state) => {
      if (this.cadenceSensor === src && state !== 'connected') this.cadence = undefined;
    });
    src.on('measurement', (m) => {
      if (this.cadenceSensor !== src || m.cadenceRpm === undefined) return; // ancien capteur remplacé : ignoré
      this.cadence = { rpm: m.cadenceRpm, t: m.t };
      if (this.trainerLive) this.publish(m.t);
    });
    src.on('log', (l, level) => this.emit('log', l, level));
    src.on('raw', (s, d) => this.emit('raw', s, d));
  }

  private publish(t: number) {
    const merged: Measurement = { t };
    for (const k of FIELDS) {
      const e = this.latest[k];
      if (e && t - e.t <= TRAINER_FRESH_MS) merged[k] = e.v;
    }
    if (this.trainerLive && this.cadence && t - this.cadence.t <= TRAINER_FRESH_MS) merged.cadenceRpm = this.cadence.rpm;
    if (this.hr && t - this.hr.t <= HR_FRESH_MS) merged.heartRateBpm = this.hr.bpm;
    this.emit('measurement', merged);
  }

  /** Sans trainer, la promesse est rejetée (jamais d'exception synchrone : les appelants ne gèrent que le rejet). */
  async setTargetPower(watts: number): Promise<void> {
    const trainer = this.requireTrainer();
    this.command = { label: `ERG ${watts} W`, at: this.now() };
    return trainer.setTargetPower(watts);
  }

  async setSimulation(p: SimulationParams): Promise<void> {
    const trainer = this.requireTrainer();
    this.command = { label: `pente ${p.gradePct.toFixed(1)} %`, at: this.now() };
    return trainer.setSimulation(p);
  }

  private requireTrainer(): TrainerAdapter {
    if (!this.trainer) throw new Error('Aucun trainer connecté');
    return this.trainer;
  }
}
