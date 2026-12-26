import type { RideMix } from '../../domain/sound/ride-mix';
import { RecordedLoop } from './recorded-loop';

/** Niveau de la roue libre à son plein : un fond, comme le pédalage. */
const LEVEL = 0.25;
/** Elle vient sans à-coup : une cadence perdue un instant ne la fait pas claquer, en s. */
const FADE_IN_S = 0.3;

/**
 * La voix de la roue libre, branchée sur `out`. Une seule responsabilité : faire cliqueter l'enregistrement d'une vraie
 * roue quand les jambes s'arrêtent et que le vélo roule encore.
 */
export class FreewheelVoice {
  private readonly loop: RecordedLoop;

  constructor(
    private readonly ctx: BaseAudioContext,
    out: AudioNode,
    fetchSound: () => Promise<ArrayBuffer>,
    log: (message: string) => void,
  ) {
    this.loop = new RecordedLoop(ctx, out, fetchSound, log, 'roue libre');
  }

  apply(mix: Pick<RideMix, 'freewheel' | 'freewheelRate'>, at = this.ctx.currentTime): void {
    this.loop.apply(mix.freewheel * LEVEL, mix.freewheelRate, at, FADE_IN_S);
  }

  /** Charge l'enregistrement d'avance ; ne rejette jamais. */
  load(): Promise<void> {
    return this.loop.load();
  }
}
