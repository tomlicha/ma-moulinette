import { tr } from '../../shared/i18n/tr';
import { Emitter } from './emitter';

/** Capteur de cadence virtuel (développement, aperçus de branche, e2e) : 92 tr/min, distinct du trainer simulé. */
export class SimulatedCadenceSensor extends Emitter {
  readonly name = tr('Capteur simulé');
  private timer?: ReturnType<typeof setInterval>;

  async connect(): Promise<void> {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.emit('measurement', { t: performance.now(), cadenceRpm: 92 }), 1000);
    this.emit('state', 'connected', this.name);
  }

  async disconnect(): Promise<void> {
    clearInterval(this.timer);
    this.emit('state', 'disconnected');
  }
}
