import { VOICES, type PasserVoice } from '../../domain/sound/passers';
import type { RideMix } from '../../domain/sound/ride-mix';
import type { SoundFrame } from '../../domain/sound/sound-frame';
import { knockLoop, pinkLoop, seeded } from './noise';

/**
 * Niveau de chaque son à son plein. Réglés à l'écoute et à la mesure (tools/audio/preview.cjs) pour vivre sous une musique :
 * un coureur qui passe est le plus présent, le sol s'entend à son grain. Le pneu et l'air sont des souffles continus : trop
 * hauts, ils font un bruit blanc (Tom, 25 décembre 2026).
 */
const LEVELS = { tyre: 0.38, grain: 1.4, cobbles: 5, air: 0.24, passer: 3.1, passerGrain: 1.6 } as const;
/** Lissage des changements, en s : l'état arrive dix fois par seconde. */
const GLIDE_S = 0.1;
const LOOP_S = 5;

interface Passer {
  hissBand: BiquadFilterNode;
  hiss: GainNode;
  whirr: GainNode;
  whirrSource: AudioBufferSourceNode;
  shade: BiquadFilterNode;
  pan: StereoPannerNode;
}

/**
 * Les voix de la route : le graphe Web Audio du pneu, de l'air et des coureurs, branché sur `out`. Une seule
 * responsabilité : faire sonner une `SoundFrame`. Marche aussi dans un contexte hors ligne (tools/audio/preview.cjs).
 */
export class RideVoices {
  private readonly tyreBand: BiquadFilterNode;
  private readonly tyre: GainNode;
  private readonly grainSource: AudioBufferSourceNode;
  private readonly grain: GainNode;
  private readonly cobblesSource: AudioBufferSourceNode;
  private readonly cobbles: GainNode;
  private readonly airBand: BiquadFilterNode;
  private readonly air: GainNode;
  private readonly passers: Passer[];

  constructor(
    private readonly ctx: BaseAudioContext,
    out: AudioNode,
  ) {
    const n = Math.floor(LOOP_S * ctx.sampleRate);
    const rand = seeded(2026);
    // L'air a deux canaux sans rapport : au casque, il entoure. Le reste est au centre, ou placé.
    const noise = this.buffer(pinkLoop(n, rand), pinkLoop(n, rand));
    const mono = this.buffer(pinkLoop(n, rand));
    const grit = this.buffer(knockLoop(n, ctx.sampleRate, { everyS: 0.006, jitter: 3, decayS: 0.0012 }, rand));
    // Un pavé tous les 14 cm environ à 8 m/s ; très irréguliers, sinon leur cadence ferait une note.
    const stones = this.buffer(knockLoop(n, ctx.sampleRate, { everyS: 0.0175, jitter: 1.6, decayS: 0.007 }, rand));

    this.tyreBand = this.filter('bandpass', 1000, 0.55);
    this.tyre = this.gain();
    this.loop(mono, 0).connect(this.tyreBand).connect(this.tyre).connect(out);

    this.grainSource = this.loop(grit, 0);
    this.grain = this.gain();
    this.grainSource.connect(this.filter('bandpass', 1900, 0.5)).connect(this.grain).connect(out);

    this.cobblesSource = this.loop(stones, 0);
    this.cobbles = this.gain();
    this.cobblesSource.connect(this.filter('lowpass', 750, 0.3)).connect(this.cobbles).connect(out);

    this.airBand = this.filter('lowpass', 300, 0.4);
    this.air = this.gain();
    const gusts = this.gain(1);
    this.loop(noise, 0).connect(this.airBand).connect(this.filter('highpass', 90, 0.5)).connect(this.air).connect(gusts).connect(out);
    // Deux oscillations lentes sans rapport simple : l'air respire sans qu'on y trouve un rythme.
    for (const [hz, depth] of [[0.083, 0.22], [0.217, 0.13]] as const) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = hz;
      lfo.connect(this.gain(depth)).connect(gusts.gain);
      lfo.start();
    }

    this.passers = Array.from({ length: VOICES }, (_, i) => this.passer(mono, grit, ((i + 1) * LOOP_S) / (VOICES + 1), out));
  }

  /** Va vers cette image sonore, en douceur, à partir de `at` (l'instant présent par défaut). */
  apply(frame: Pick<SoundFrame, 'ride' | 'passers'>, at = this.ctx.currentTime): void {
    this.applyRide(frame.ride, at);
    this.passers.forEach((p, i) => this.applyPasser(p, frame.passers[i], at));
  }

  private applyRide(m: RideMix, at: number): void {
    const to = glide(at);
    to(this.tyre.gain, m.tyre * LEVELS.tyre);
    to(this.tyreBand.frequency, m.tyreHz);
    to(this.grain.gain, m.grain * LEVELS.grain);
    to(this.grainSource.playbackRate, m.rollRate);
    to(this.cobbles.gain, m.cobbles * LEVELS.cobbles);
    to(this.cobblesSource.playbackRate, m.rollRate);
    to(this.air.gain, m.air * LEVELS.air);
    to(this.airBand.frequency, m.airHz);
  }

  private applyPasser(p: Passer, v: PasserVoice | undefined, at: number): void {
    const to = glide(at);
    to(p.hiss.gain, v ? v.level * LEVELS.passer : 0);
    to(p.whirr.gain, v ? v.level * LEVELS.passerGrain : 0);
    if (!v) return; // il s'éteint là où il était
    const roll = Math.min(1, v.speedMs / 14);
    to(p.hissBand.frequency, 1000 + 1100 * roll);
    to(p.whirrSource.playbackRate, Math.min(2.5, Math.max(0.3, v.speedMs / 7)));
    to(p.shade.frequency, 1200 + 7000 * v.clarity ** 3);
    to(p.pan.pan, v.pan);
  }

  private passer(noise: AudioBuffer, grit: AudioBuffer, offsetS: number, out: AudioNode): Passer {
    const hissBand = this.filter('bandpass', 1500, 0.8);
    const hiss = this.gain();
    const whirr = this.gain();
    const shade = this.filter('lowpass', 6000, 0.3);
    const pan = this.ctx.createStereoPanner();
    this.loop(noise, offsetS).connect(hissBand).connect(hiss).connect(shade);
    // Sa transmission : un grain fin et clair, ce qui dit « un vélo » plutôt que « du vent ».
    const whirrSource = this.loop(grit, offsetS);
    whirrSource.connect(this.filter('bandpass', 3000, 1.1)).connect(whirr).connect(shade);
    shade.connect(pan).connect(out);
    return { hissBand, hiss, whirr, whirrSource, shade, pan };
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
