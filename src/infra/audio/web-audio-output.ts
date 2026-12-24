import type { SoundFrame } from '../../domain/sound/sound-frame';
import { createLimiter } from './limiter';

/** Les voix, quel que soit leur graphe (`RideVoices`). */
export interface Voices {
  apply(frame: SoundFrame): void;
}

export interface WebAudioOutputDeps {
  /** Ouvre un contexte audio ; peut échouer (navigateur sans Web Audio). */
  open: () => AudioContext;
  voices: (ctx: AudioContext, out: AudioNode) => Voices;
  log: (message: string) => void;
}

/** Fondu vers le silence (constante de temps) et délai avant de mettre le contexte en veille, en s. */
const FADE_S = 0.15;
const SLEEP_AFTER_S = 1.2;

/**
 * La sortie audio du navigateur : ouvre le contexte, le débloque au premier geste, le rend au système quand rien ne joue.
 *
 * Une seule responsabilité : la vie du contexte audio. Un contexte refusé ou interrompu (appel, autre application) n'est
 * jamais une erreur pour l'appelant : on roule sans son jusqu'au prochain geste ou au retour de la page.
 */
export class WebAudioOutput {
  private ctx: AudioContext | undefined;
  private master: GainNode | undefined;
  private voices: Voices | undefined;
  private failed = false;
  private playing = false;
  private resuming = false;
  private volume = 0;
  private sleep: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly deps: WebAudioOutputDeps) {}

  /** État du contexte, pour les scénarios de bout en bout ; `undefined` : pas encore ouvert. */
  get state(): string | undefined {
    return this.ctx?.state;
  }

  /** À appeler dans un geste du coureur (toucher, touche) : le seul moment où le navigateur accepte de démarrer le son. */
  unlock(): void {
    const first = !this.ctx;
    const ctx = this.context();
    if (!ctx || ctx.state === 'running' || !(first || this.playing)) return;
    this.resuming = false; // une demande faite hors d'un geste peut rester sans réponse : celle-ci compte
    this.resume(ctx);
    if (!this.playing) this.sleepSoon(ctx);
  }

  play(frame: SoundFrame): void {
    const ctx = this.context();
    if (!ctx) return;
    clearTimeout(this.sleep);
    if (!this.playing) {
      this.playing = true;
      this.master!.gain.setTargetAtTime(this.volume, ctx.currentTime, FADE_S);
    }
    if (ctx.state !== 'running') this.resume(ctx);
    try {
      this.voices ??= this.deps.voices(ctx, this.master!);
      this.voices.apply(frame);
    } catch (e) {
      this.giveUp(e);
    }
  }

  hush(): void {
    if (!this.playing) return;
    this.playing = false;
    if (!this.ctx) return;
    this.master!.gain.setTargetAtTime(0, this.ctx.currentTime, FADE_S);
    this.sleepSoon(this.ctx);
  }

  /** `volume` de 0 à 1, tel que réglé : l'oreille est logarithmique, le gain suit son carré. */
  setVolume(volume: number): void {
    this.volume = volume ** 2;
    if (this.playing && this.ctx) this.master!.gain.setTargetAtTime(this.volume, this.ctx.currentTime, FADE_S);
  }

  private context(): AudioContext | undefined {
    if (this.ctx || this.failed) return this.ctx;
    try {
      const ctx = this.deps.open();
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      const limiter = createLimiter(ctx);
      this.master.connect(limiter.input);
      limiter.output.connect(ctx.destination);
      this.ctx = ctx;
    } catch (e) {
      this.giveUp(e);
    }
    return this.ctx;
  }

  private resume(ctx: AudioContext): void {
    if (this.resuming) return;
    this.resuming = true;
    ctx.resume().then(
      () => (this.resuming = false),
      () => (this.resuming = false), // refusé : le prochain geste réessaiera
    );
  }

  private sleepSoon(ctx: AudioContext): void {
    clearTimeout(this.sleep);
    this.sleep = setTimeout(() => {
      if (!this.playing) ctx.suspend().catch(() => {}); // déjà fermé ou interrompu : rien à rendre
    }, SLEEP_AFTER_S * 1000);
  }

  private giveUp(e: unknown): void {
    this.failed = true;
    this.playing = false;
    this.ctx?.close().catch(() => {});
    this.ctx = undefined;
    this.deps.log(`son indisponible : ${e instanceof Error ? e.message : e}`);
  }
}

/**
 * Ouvre le contexte audio de la page. Sur iPhone et iPad, `ambient` laisse jouer la musique d'une autre application au lieu
 * de la couper ; ailleurs, l'API n'existe pas et rien n'est à demander.
 */
export function openAudioContext(): AudioContext {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'ambient';
  return new AudioContext({ latencyHint: 'balanced' });
}
