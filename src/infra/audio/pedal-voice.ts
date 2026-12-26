import type { RideMix } from '../../domain/sound/ride-mix';
import { seamless } from './seamless';

/** Niveau du pédalage à son plein : très léger (Tom, 26 décembre 2026), réglé à la mesure (tools/audio/preview.cjs). */
const LEVEL = 0.25;
/** Chaque poussée se sent sans pomper : le niveau bat à peine (≈ 2 dB), et la chaîne s'éclaircit quand elle tire. */
const DEPTH = 0.1;
const TONE_HZ = 2800;
const BRIGHTEN_HZ = 1200;
/** Lissage des changements, en s : l'état arrive dix fois par seconde. Les jambes arrêtées, le son s'arrête plus vite. */
const GLIDE_S = 0.15;
const STOP_S = 0.08;
/** Fondu qui ferme la boucle, et bouts laissés de côté (le MP3 y ajoute du silence), en s. */
const LOOP_FADE_S = 1.5;
const TRIM_S = 0.1;
/** Un enregistrement manqué se redemande après ce délai, en s. */
const RETRY_S = 60;

/**
 * La voix du pédalage, branchée sur `out`. Une seule responsabilité : faire sonner un enregistrement de vrai vélo au
 * niveau, à la vitesse et au rythme des jambes d'un `RideMix`, chargé au premier coup de pédale. S'il manque (hors ligne),
 * on pédale en silence.
 */
export class PedalVoice {
  private playing: { source: AudioBufferSourceNode; gain: GainNode; beat: OscillatorNode } | undefined;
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

  apply(mix: Pick<RideMix, 'pedal' | 'pedalRate' | 'strokeHz'>, at = this.ctx.currentTime): void {
    if (!this.playing) {
      if (mix.pedal > 0 && !this.loading && at >= this.retryAt) void this.load();
      return;
    }
    this.playing.gain.gain.setTargetAtTime(mix.pedal * LEVEL, at, mix.pedal ? GLIDE_S : STOP_S);
    if (!mix.pedal) return; // il s'éteint à la vitesse et au rythme qu'il avait
    this.playing.source.playbackRate.setTargetAtTime(mix.pedalRate, at, GLIDE_S);
    this.playing.beat.frequency.setTargetAtTime(mix.strokeHz, at, GLIDE_S);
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

  private start(recording: AudioBuffer): { source: AudioBufferSourceNode; gain: GainNode; beat: OscillatorNode } {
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
    const swing = ctx.createGain();
    swing.gain.value = 1 - DEPTH;
    const depth = ctx.createGain();
    depth.gain.value = DEPTH;
    const beat = ctx.createOscillator();
    beat.frequency.value = 80 / 30; // sinon 440 Hz jusqu'au premier réglage
    beat.connect(depth).connect(swing.gain);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = TONE_HZ;
    tone.Q.value = 0.4;
    const bright = ctx.createGain();
    bright.gain.value = BRIGHTEN_HZ;
    beat.connect(bright).connect(tone.frequency);
    source.connect(gain).connect(swing).connect(tone).connect(this.out);
    beat.start();
    source.start();
    return { source, gain, beat };
  }
}
