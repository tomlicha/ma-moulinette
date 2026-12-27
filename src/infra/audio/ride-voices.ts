import { VOICES, type PasserVoice } from '../../domain/sound/passers';
import type { RideMix } from '../../domain/sound/ride-mix';
import type { SoundFrame } from '../../domain/sound/sound-frame';
import { knockLoop, pinkLoop, seeded } from './noise';

/**
 * Niveau de chaque son à son plein. Réglés à l'écoute et à la mesure (tools/audio/preview.cjs) : tout doit rester un fond
 * diffus et délicat (Tom, 26 décembre 2026). Un coureur qui passe s'entend à peine plus que le reste (« bien trop intense »).
 */
const LEVELS = { cobbles: 0.6, passer: 0.11 } as const;
/** Lissage des changements, en s : l'état arrive dix fois par seconde. */
const GLIDE_S = 0.1;
const LOOP_S = 5;

interface Passer {
  hissBand: BiquadFilterNode;
  hiss: GainNode;
  shade: BiquadFilterNode;
  pan: StereoPannerNode;
}

/**
 * Les voix de la route calculées en direct : le graphe Web Audio des pavés et des coureurs, branché sur `out`. Une seule
 * responsabilité : faire sonner une `SoundFrame`. Le pédalage et la roue libre, eux, sont enregistrés (`PedalVoice`, `FreewheelVoice`) ; le pneu a sa
 * voix (`TyreVoice`). Marche aussi dans un
 * contexte hors ligne (tools/audio/preview.cjs).
 */
export class RideVoices {
  private readonly cobblesSource: AudioBufferSourceNode;
  private readonly cobbles: GainNode;
  private readonly passers: Passer[];

  constructor(
    private readonly ctx: BaseAudioContext,
    out: AudioNode,
  ) {
    const n = Math.floor(LOOP_S * ctx.sampleRate);
    const rand = seeded(2026);
    const mono = this.buffer(pinkLoop(n, rand));
    // Un pavé tous les 14 cm environ à 8 m/s ; très irréguliers, sinon leur cadence ferait une note.
    const stones = this.buffer(knockLoop(n, ctx.sampleRate, { everyS: 0.0175, jitter: 1.6, decayS: 0.007 }, rand));

    this.cobblesSource = this.loop(stones, 0);
    this.cobbles = this.gain();
    this.cobblesSource.connect(this.filter('lowpass', 750, 0.3)).connect(this.cobbles).connect(out);

    this.passers = Array.from({ length: VOICES }, (_, i) => this.passer(mono, ((i + 1) * LOOP_S) / (VOICES + 1), out));
  }

  /** Va vers cette image sonore, en douceur, à partir de `at` (l'instant présent par défaut). */
  apply(frame: Pick<SoundFrame, 'ride' | 'passers'>, at = this.ctx.currentTime): void {
    this.applyRide(frame.ride, at);
    this.passers.forEach((p, i) => this.applyPasser(p, frame.passers[i], at));
  }

  private applyRide(m: RideMix, at: number): void {
    const to = glide(at);
    to(this.cobbles.gain, m.cobbles * LEVELS.cobbles);
    to(this.cobblesSource.playbackRate, m.rollRate);
  }

  private applyPasser(p: Passer, v: PasserVoice | undefined, at: number): void {
    const to = glide(at);
    to(p.hiss.gain, v ? v.level * LEVELS.passer : 0);
    if (!v) return; // il s'éteint là où il était
    const roll = Math.min(1, v.speedMs / 14);
    to(p.hissBand.frequency, 650 + 550 * roll);
    to(p.shade.frequency, 800 + 2200 * v.clarity ** 3);
    to(p.pan.pan, v.pan);
  }

  /** Un souffle large et sourd : on sait qu'il est là et de quel côté, sans grain ni mécanique. */
  private passer(noise: AudioBuffer, offsetS: number, out: AudioNode): Passer {
    const hissBand = this.filter('bandpass', 900, 0.5);
    const hiss = this.gain();
    const shade = this.filter('lowpass', 3000, 0.3);
    const pan = this.ctx.createStereoPanner();
    this.loop(noise, offsetS).connect(hissBand).connect(hiss).connect(shade);
    shade.connect(pan).connect(out);
    return { hissBand, hiss, shade, pan };
  }

  private buffer(...channels: Float32Array[]): AudioBuffer {
    const b = this.ctx.createBuffer(channels.length, channels[0]!.length, this.ctx.sampleRate);
    channels.forEach((c, i) => b.getChannelData(i).set(c));
    return b;
  }

  private loop(buffer: AudioBuffer, offsetS: number): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.start(0, offsetS);
    return s;
  }

  private gain(value = 0): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = value;
    return g;
  }

  private filter(type: BiquadFilterType, hz: number, q: number): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
  }
}

const glide = (at: number) => (p: AudioParam, value: number) => void p.setTargetAtTime(value, at, GLIDE_S);
