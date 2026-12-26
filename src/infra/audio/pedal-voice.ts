import type { RideMix } from '../../domain/sound/ride-mix';
import { seamless } from './seamless';

/** Niveau du pédalage à son plein : très léger (Tom, 26 décembre 2026), réglé à la mesure (tools/audio/preview.cjs). */
const LEVEL = 0.4;
/** Lissage des changements, en s : l'état arrive dix fois par seconde. */
const GLIDE_S = 0.15;
/** Fondu qui ferme la boucle, et bouts laissés de côté (le MP3 y ajoute du silence), en s. */
const LOOP_FADE_S = 1.5;
const TRIM_S = 0.1;
/** Un enregistrement manqué se redemande après ce délai, en s. */
const RETRY_S = 60;

/**
 * La voix du pédalage, branchée sur `out`. Une seule responsabilité : faire sonner un enregistrement de vrai vélo au
 * niveau et à la vitesse d'un `RideMix`, chargé au premier coup de pédale. S'il manque (hors ligne), on pédale en silence.
 */
export class PedalVoice {
  private playing: { source: AudioBufferSourceNode; gain: GainNode } | undefined;
  private loading = false;
  private retryAt = 0;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: AudioNode,
    private readonly fetchSound: () => Promise<ArrayBuffer>,
    private readonly log: (message: string) => void,
  ) {}

  get ready(): boolean {
    return !!this.playing;
  }

  apply(mix: Pick<RideMix, 'pedal' | 'pedalRate'>, at = this.ctx.currentTime): void {
    if (!this.playing) {
      if (mix.pedal > 0 && !this.loading && at >= this.retryAt) void this.load();
      return;
    }
    this.playing.gain.gain.setTargetAtTime(mix.pedal * LEVEL, at, GLIDE_S);
    this.playing.source.playbackRate.setTargetAtTime(mix.pedalRate, at, GLIDE_S);
  }

  /** Charge l'enregistrement d'avance ; ne rejette jamais. */
  async load(): Promise<void> {
    this.loading = true;
    try {
      this.playing = this.start(await this.ctx.decodeAudioData(await this.fetchSound()));
    } catch (e) {
      this.retryAt = this.ctx.currentTime + RETRY_S;
      this.log(`pédalage sans son : ${e instanceof Error ? e.message : e}`);
    } finally {
      this.loading = false;
    }
  }

  private start(recording: AudioBuffer): { source: AudioBufferSourceNode; gain: GainNode } {
    const { ctx } = this;
    const rate = recording.sampleRate;
    const channels = Array.from({ length: recording.numberOfChannels }, (_, i) => seamless(recording.getChannelData(i), LOOP_FADE_S * rate, Math.floor(TRIM_S * rate)));
    const loop = ctx.createBuffer(channels.length, channels[0]!.length, rate);
    channels.forEach((c, i) => loop.copyToChannel(c, i));
    const source = ctx.createBufferSource();
    source.buffer = loop;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(this.out);
    source.start();
    return { source, gain };
  }
}
