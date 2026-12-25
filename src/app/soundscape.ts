import { Passers, type HeardRider } from '../domain/sound/passers';
import { placeMix, type Surroundings } from '../domain/sound/places';
import { rideMix, type RideSoundState } from '../domain/sound/ride-mix';
import type { SoundFrame } from '../domain/sound/sound-frame';
import type { SoundSettings } from './sound-settings';

/** Ce qui joue (infra/audio/web-audio-output.ts). */
export interface SoundOutput {
  play(frame: SoundFrame): void;
  /** Fond vers le silence. */
  hush(): void;
  setVolume(volume: number): void;
}

/**
 * Le son de la sortie : quand on entend quelque chose, et quoi.
 *
 * Une seule responsabilité : réunir l'état du joueur, les coureurs autour de lui et l'endroit où il est en une image sonore, ou le silence. Elle
 * ne sait pas comment le son se fabrique (`SoundOutput`), ni où l'on roule : l'appelant lui dit le sol et la vitesse.
 */
export class Soundscape {
  private readonly passers = new Passers();
  private heard: readonly HeardRider[] = [];
  private around: Surroundings | undefined;
  private current: SoundFrame | undefined;

  constructor(
    private readonly output: SoundOutput,
    private readonly settings: SoundSettings,
    /** L'écran de la sortie est sous les yeux du coureur. */
    private readonly inView: () => boolean,
  ) {
    output.setVolume(settings.volume);
  }

  /** Ce qui sonne en ce moment ; `undefined` : silence. */
  get playing(): SoundFrame | undefined {
    return this.current;
  }

  /** Les coureurs autour du joueur, tels que la vue 3D les place. */
  traffic(riders: readonly HeardRider[]): void {
    this.heard = riders;
  }

  /** L'endroit où est le joueur, tel que la vue 3D le montre. */
  surroundings(around: Surroundings): void {
    this.around = around;
  }

  /** Un pas de la sortie ou de la course. */
  step(state: RideSoundState): void {
    if (!this.settings.on || !this.inView()) return this.silence();
    this.current = { ride: rideMix(state), passers: this.passers.update(this.heard), places: placeMix(this.around, state.ground) };
    this.output.play(this.current);
  }

  /** Pause, arrêt, écran quitté ou page cachée. */
  silence(): void {
    this.heard = [];
    this.around = undefined;
    this.passers.reset();
    if (!this.current) return;
    this.current = undefined;
    this.output.hush();
  }

  setOn(on: boolean): void {
    this.settings.on = on;
    if (!on) this.silence();
  }

  setVolume(volume: number): void {
    this.settings.volume = volume;
    this.output.setVolume(this.settings.volume);
  }
}
