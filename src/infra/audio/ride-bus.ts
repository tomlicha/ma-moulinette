import type { SoundFrame } from '../../domain/sound/sound-frame';

/** De combien les sons de la sortie sont remontés : ils s'entendaient trop peu (Tom, 26 décembre 2026), soit +9,5 dB. */
export const RIDE_GAIN = 3;
/** Vers la route, le dehors entendu par la porte enfle sans saut ; au retour au garage, il redescend avant que le son revienne. En s. */
const TO_RIDE_S = 0.6;
const TO_GARAGE_S = 0.15;

/**
 * La tranche de la route (pédalage, pavés, coureurs, lieux), branchée sur `out`. Une seule responsabilité : remonter leur
 * niveau en sortie, sans toucher à leur équilibre. Au garage, ce qui entre par la porte garde le sien.
 */
export class RideBus {
  private readonly gain: GainNode;

  constructor(
    private readonly ctx: BaseAudioContext,
    out: AudioNode,
  ) {
    this.gain = ctx.createGain();
    this.gain.connect(out);
  }

  /** Là où les voix de la route se branchent. */
  get input(): AudioNode {
    return this.gain;
  }

  apply(frame: Pick<SoundFrame, 'garage'>, at = this.ctx.currentTime): void {
    this.gain.gain.setTargetAtTime(frame.garage ? 1 : RIDE_GAIN, at, frame.garage ? TO_GARAGE_S : TO_RIDE_S);
  }
}
