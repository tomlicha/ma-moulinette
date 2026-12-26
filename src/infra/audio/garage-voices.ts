import type { GarageHit, GarageMix, GarageSound } from '../../domain/sound/garage-mix';
import { seeded } from './noise';

/** Où est chaque son dans l'enregistrement, en s : [début, durée] (posés là par tools/audio/garage.sh). */
export const GARAGE_PARTS: Record<'roll' | GarageSound, readonly (readonly [number, number])[]> = {
  roll: [[0.05, 1.15]],
  thud: [[1.5, 0.95]],
  unhook: [[2.7, 0.45]],
  // Quatre pas, pour qu'aucun ne se répète deux fois de suite.
  step: [[3.3, 0.35], [3.8, 0.35], [4.3, 0.35], [4.8, 0.35]],
  clip: [[5.3, 0.3]],
};

/** Niveau de chaque son à son plein, réglé à la mesure (tools/audio/preview.cjs … garage) : discrets, rien ne claque. */
const LEVELS: Record<'roll' | GarageSound, number> = { roll: 0.34, thud: 0.4, unhook: 0.45, step: 0.08, clip: 0.45 };
/** Le rideau se tait de lui-même ce temps après la dernière image qui l'a vu bouger : une image manquée ne l'éteint pas, un écran quitté si. */
const ROLL_HOLD_S = 0.18;
const ROLL_FADE_S = 0.03;
/** Un enregistrement manqué se redemande après ce délai, en s. */
const RETRY_S = 60;

/**
 * Les voix du garage, branchées sur `out`. Une seule responsabilité : faire sonner un `GarageMix` depuis un enregistrement
 * chargé la première fois qu'on en a besoin. S'il manque (hors ligne), le garage est muet.
 */
export class GarageVoices {
  private sounds: AudioBuffer | undefined;
  private loading = false;
  private retryAt = 0;
  private rolling: { source: AudioBufferSourceNode; gain: GainNode; until: number } | undefined;
  private lastHitAt = -1;
  private lastStep = 0;
  private readonly rand = seeded(2026);

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: AudioNode,
    private readonly fetchSounds: () => Promise<ArrayBuffer>,
    private readonly log: (message: string) => void,
  ) {}

  get ready(): boolean {
    return !!this.sounds;
  }

  apply(mix: GarageMix | undefined, at = this.ctx.currentTime): void {
    if (!mix) return;
    if (!this.sounds) {
      if (!this.loading && at >= this.retryAt) void this.load();
      return; // un bruit d'avant l'enregistrement est perdu : en retard, il ne voudrait plus rien dire
    }
    if (mix.roll > 0) this.roll(this.sounds, mix.roll, at);
    // Contexte en veille : son horloge est arrêtée, les bruits s'empileraient et partiraient tous au réveil.
    if (!mix.hits.length || at === this.lastHitAt) return;
    this.lastHitAt = at;
    for (const hit of mix.hits) this.hit(this.sounds, hit, at);
  }

  /** Charge l'enregistrement d'avance ; ne rejette jamais. */
  async load(): Promise<void> {
    this.loading = true;
    try {
      this.sounds = await this.ctx.decodeAudioData(await this.fetchSounds());
    } catch (e) {
      this.retryAt = this.ctx.currentTime + RETRY_S;
      this.log(`garage sans son : ${e instanceof Error ? e.message : e}`);
    } finally {
      this.loading = false;
    }
  }

  private roll(sounds: AudioBuffer, level: number, at: number): void {
    if (!this.rolling || at >= this.rolling.until) {
      const [start, dur] = GARAGE_PARTS.roll[0]!;
      const source = this.ctx.createBufferSource();
      source.buffer = sounds;
      source.loop = true;
      source.loopStart = start;
      source.loopEnd = start + dur;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(this.panned(0.35));
      source.start(at, start);
      this.rolling = { source, gain, until: 0 };
    }
    const { source, gain } = this.rolling;
    const until = at + ROLL_HOLD_S + ROLL_FADE_S * 6;
    gain.gain.cancelScheduledValues(at);
    gain.gain.setTargetAtTime(level * LEVELS.roll, at, ROLL_FADE_S);
    gain.gain.setTargetAtTime(0, at + ROLL_HOLD_S, ROLL_FADE_S);
    source.stop(until);
    this.rolling.until = until;
  }

  private hit(sounds: AudioBuffer, hit: GarageHit, at: number): void {
    const parts = GARAGE_PARTS[hit.sound];
    let k = 0;
    if (parts.length > 1) k = this.lastStep = (this.lastStep + 1 + Math.floor(this.rand() * (parts.length - 1))) % parts.length;
    const source = this.ctx.createBufferSource();
    source.buffer = sounds;
    // Le même pas, jamais tout à fait pareil.
    if (hit.sound === 'step') source.playbackRate.value = 0.94 + 0.12 * this.rand();
    const gain = this.ctx.createGain();
    gain.gain.value = hit.level * LEVELS[hit.sound];
    source.connect(gain).connect(this.panned(hit.pan));
    source.start(at + (hit.delayS ?? 0), ...parts[k]!);
  }

  private panned(pan: number): AudioNode {
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(this.out);
    return p;
  }
}
