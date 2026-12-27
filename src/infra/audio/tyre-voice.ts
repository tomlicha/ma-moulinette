import type { RideMix } from '../../domain/sound/ride-mix';
import { seeded, tyreLoop } from './noise';

/** Niveau du pneu à son plein : environ 9 dB au-dessus du pédalage, il doit ressortir (Tom, 27 décembre 2026). */
const LEVEL = 0.055;
/** Lissage des changements, en s : l'état arrive dix fois par seconde. */
const GLIDE_S = 0.15;
const LOOP_S = 5;
/** Le pneu n'a rien au-dessus de 16 kHz : à 32 kHz, la boucle se calcule plus vite. */
const RATE = 32_000;

/**
 * La voix du pneu, branchée sur `out`. Une seule responsabilité : faire rouler une boucle calculée au niveau et à la
 * vitesse d'un `RideMix`, fabriquée au premier tour de roue.
 */
export class TyreVoice {
  private playing: { source: AudioBufferSourceNode; gain: GainNode } | undefined;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: AudioNode,
  ) {}

  get ready(): boolean {
    return !!this.playing;
  }

  apply(mix: Pick<RideMix, 'tyre' | 'tyreRate'>, at = this.ctx.currentTime): void {
    if (!this.playing) {
      if (mix.tyre <= 0) return;
      this.playing = this.start();
    }
    this.playing.gain.gain.setTargetAtTime(mix.tyre * LEVEL, at, GLIDE_S);
    if (mix.tyre) this.playing.source.playbackRate.setTargetAtTime(mix.tyreRate, at, GLIDE_S); // il s'éteint à sa vitesse
  }

  private start(): { source: AudioBufferSourceNode; gain: GainNode } {
    const { ctx } = this;
    const samples = tyreLoop(LOOP_S * RATE, RATE, seeded(2026));
    const buffer = ctx.createBuffer(1, samples.length, RATE);
    buffer.getChannelData(0).set(samples);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(this.out);
    source.start();
    return { source, gain };
  }
}
