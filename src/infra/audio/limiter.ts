/** En dessous, le son passe tel quel ; au-dessus, il se tasse vers `CEILING` sans jamais l'atteindre. */
const KNEE = 0.6;
const CEILING = 0.97;
/** Plus fort signal que la courbe sait encore tasser. */
const RANGE = 4;

/** La courbe : ce qui sort pour une entrée `x`. */
export function limited(x: number): number {
  const a = Math.abs(x);
  if (a <= KNEE) return x;
  const room = CEILING - KNEE;
  return Math.sign(x) * (KNEE + room * Math.tanh((a - KNEE) / room));
}

/**
 * Un limiteur posé avant la sortie : à plein volume, un coureur dans une descente ne sature pas. Une courbe plutôt que le
 * compresseur du navigateur, qui remonte de lui-même le niveau et baisserait la route à chaque passage.
 */
export function createLimiter(ctx: BaseAudioContext): { input: AudioNode; output: AudioNode } {
  const input = ctx.createGain();
  input.gain.value = 1 / RANGE; // l'entrée d'un `WaveShaper` va de −1 à 1
  const shaper = ctx.createWaveShaper();
  const n = 4097;
  shaper.curve = Float32Array.from({ length: n }, (_, i) => limited(((2 * i) / (n - 1) - 1) * RANGE));
  input.connect(shaper);
  return { input, output: shaper };
}
