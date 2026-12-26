import type { RideMix } from '../../domain/sound/ride-mix';
import { RecordedLoop } from './recorded-loop';

/** Niveau du pédalage à son plein : un fond (Tom, 26 décembre 2026 : « encore plus discret »), réglé à la mesure. */
const LEVEL = 0.25;
/** Chaque poussée se sent sans pomper : le niveau bat à peine (≈ 2 dB). */
const DEPTH = 0.1;
/** Lissage des changements, en s : l'état arrive dix fois par seconde. */
const GLIDE_S = 0.15;

/**
 * La voix du pédalage, branchée sur `out`. Une seule responsabilité : faire sonner l'enregistrement d'un vrai pédalier au
 * niveau, à la vitesse et au rythme des jambes d'un `RideMix`, chargé au premier coup de pédale.
 */
export class PedalVoice {
  private readonly loop: RecordedLoop;
  private readonly beat: OscillatorNode;

  constructor(
    private readonly ctx: BaseAudioContext,
    out: AudioNode,
    fetchSound: () => Promise<ArrayBuffer>,
    log: (message: string) => void,
  ) {
    const swing = ctx.createGain();
    swing.gain.value = 1 - DEPTH;
    const depth = ctx.createGain();
    depth.gain.value = DEPTH;
    this.beat = ctx.createOscillator();
    this.beat.frequency.value = 80 / 30; // sinon 440 Hz jusqu'au premier réglage
    this.beat.connect(depth).connect(swing.gain);
    swing.connect(out);
    this.beat.start();
    this.loop = new RecordedLoop(ctx, swing, fetchSound, log, 'pédalage');
  }

  get ready(): boolean {
    return this.loop.ready;
  }

  apply(mix: Pick<RideMix, 'pedal' | 'pedalRate' | 'strokeHz'>, at = this.ctx.currentTime): void {
    this.loop.apply(mix.pedal * LEVEL, mix.pedalRate, at, GLIDE_S);
    if (mix.pedal) this.beat.frequency.setTargetAtTime(mix.strokeHz, at, GLIDE_S); // il s'éteint au rythme qu'il avait
  }

  /** Charge l'enregistrement d'avance ; ne rejette jamais. */
  load(): Promise<void> {
    return this.loop.load();
  }
}
