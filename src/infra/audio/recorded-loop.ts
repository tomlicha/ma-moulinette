import { seamless } from './seamless';

/** Fondu qui ferme la boucle, et bouts laissés de côté (le MP3 y ajoute du silence), en s. */
const LOOP_FADE_S = 1.5;
const TRIM_S = 0.1;
/** Le son s'arrête plus vite qu'il ne vient, en s. */
const STOP_S = 0.08;
/** Un enregistrement manqué se redemande après ce délai, en s. */
const RETRY_S = 60;

/**
 * Un enregistrement joué en boucle, branché sur `out`. Une seule responsabilité : le charger la première fois qu'on veut
 * l'entendre, puis le mener au niveau et à la vitesse demandés. S'il manque (hors ligne), il reste muet.
 */
export class RecordedLoop {
  private playing: { source: AudioBufferSourceNode; gain: GainNode } | undefined;
  private loading = false;
  private retryAt = 0;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: AudioNode,
    private readonly fetchSound: () => Promise<ArrayBuffer>,
    private readonly log: (message: string) => void,
    /** Ce qu'on perd s'il manque, pour le journal. */
    private readonly name: string,
  ) {}

  get ready(): boolean {
    return !!this.playing;
  }

  /** Va vers ce niveau (`fadeInS` : lissage, en s) et cette vitesse de lecture ; à zéro, il s'éteint à la vitesse qu'il avait. */
  apply(level: number, rate: number, at: number, fadeInS: number): void {
    if (!this.playing) {
      if (level > 0 && !this.loading && at >= this.retryAt) void this.load();
      return;
    }
    this.playing.gain.gain.setTargetAtTime(level, at, level ? fadeInS : STOP_S);
    if (level) this.playing.source.playbackRate.setTargetAtTime(rate, at, fadeInS);
  }

  /** Charge l'enregistrement d'avance ; ne rejette jamais. */
  async load(): Promise<void> {
    this.loading = true;
    try {
      this.playing = this.start(await this.ctx.decodeAudioData(await this.fetchSound()));
    } catch (e) {
      this.retryAt = this.ctx.currentTime + RETRY_S;
      this.log(`${this.name} sans son : ${e instanceof Error ? e.message : e}`);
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
