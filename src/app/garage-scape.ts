import { GarageEar, NO_GARAGE, type GarageHeard, type GarageMix } from '../domain/sound/garage-mix';
import { fainter, placeMix, type PlaceMix } from '../domain/sound/places';
import { rideMix } from '../domain/sound/ride-mix';
import type { SoundFrame } from '../domain/sound/sound-frame';
import type { SoundOutput } from './soundscape';

export interface GarageScapeDeps {
  /** Le son est allumé, et un geste l'a déjà débloqué : avant, les bruits s'empileraient et partiraient ensemble. */
  audible(): boolean;
  setTimer(cb: () => void, ms: number): unknown;
  clearTimer(id: unknown): void;
}

/** Sans rien qui bouge depuis ce temps, le dehors s'efface : un bruit constant n'apprend rien. */
export const REST_MS = 12_000;
/** Le temps qu'il s'efface. */
export const FADE_MS = 4000;

const STILL = rideMix({ speedMs: 0, pedalling: false, ground: 'asphalt' });
const NOWHERE = placeMix(undefined, 'asphalt');

/**
 * Le son du garage : quand on y entend quelque chose. Une seule responsabilité : jouer ce que le garage donne à entendre
 * tant qu'il s'y passe quelque chose, laisser entrer le dehors, puis rendre le silence. Sorti par la porte, le dehors reste
 * jusqu'à ce que la sortie prenne le relais (`handOver`).
 */
export class GarageScape {
  private readonly ear = new GarageEar();
  private current: SoundFrame | undefined;
  private fading = false;
  private timer: unknown;
  private leaving = false;

  constructor(
    private readonly output: Pick<SoundOutput, 'play' | 'hush'>,
    private readonly deps: GarageScapeDeps,
  ) {}

  /** Ce qui sonne en ce moment ; `undefined` : silence. */
  get playing(): SoundFrame | undefined {
    return this.current;
  }

  /** Il est sorti par la porte : l'écran Sortie prolonge le garage. */
  get out(): boolean {
    return this.leaving;
  }

  /** Une image du garage ; `outside` : ce qu'il y a derrière la porte, lu seulement si on l'entend. */
  frame(heard: GarageHeard, outside: () => PlaceMix | undefined): void {
    const garage = this.ear.hear(heard);
    this.leaving = heard.leaving > 0;
    if (!this.deps.audible()) return this.stop();
    const stirs = garage.roll > 0 || garage.hits.length > 0 || this.leaving;
    if (!stirs && (!this.current || this.fading)) return;
    this.play(garage, garage.outside > 0 ? fainter(outside() ?? NOWHERE, garage.outside) : NOWHERE);
    if (!stirs) return;
    this.fading = false;
    this.after(REST_MS, () => this.fade());
  }

  /** Garage quitté ou page cachée, son coupé : silence. */
  stop(): void {
    if (!this.current) return;
    this.handOver();
    this.output.hush();
  }

  /** La sortie sonne à son tour : plus rien ici ne doit la faire taire. */
  handOver(): void {
    this.deps.clearTimer(this.timer);
    this.current = undefined;
    this.fading = false;
  }

  private fade(): void {
    this.fading = true;
    this.play(NO_GARAGE, NOWHERE);
    this.after(FADE_MS, () => this.stop());
  }

  private play(garage: GarageMix, places: PlaceMix): void {
    this.current = { ride: STILL, passers: [], places, garage };
    this.output.play(this.current);
  }

  private after(ms: number, cb: () => void): void {
    this.deps.clearTimer(this.timer);
    this.timer = this.deps.setTimer(cb, ms);
  }
}
