/**
 * Les couleurs d'une chaussette, tirées de sa seule couleur, jamais de celle d'une autre pièce (le maillot porté n'y est
 * pour rien) : `accent` pour le liseré, le talon et la pointe, qui tranchent (la même teinte en profond sur une couleur
 * claire, blanc cassé sur une foncée) ; `shade` pour la gorge sous le revers et l'intérieur, un ton en retrait.
 */
const DARK = 0x000000;
const LIGHT = 0xf4f4f0;
/** Au-dessus de cette luminance, la couleur est claire. */
const BRIGHT = 0.25;

export function sockColours(colour: number): { accent: number; shade: number } {
  const bright = luminance(colour) > BRIGHT;
  return { accent: bright ? mix(colour, DARK, 0.65) : mix(colour, LIGHT, 0.86), shade: bright ? mix(colour, DARK, 0.26) : mix(colour, LIGHT, 0.14) };
}

const channels = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const;

/** Luminance relative d'une couleur sRGB, de 0 (noir) à 1 (blanc). */
function luminance(c: number): number {
  const [r, g, b] = channels(c).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function mix(from: number, to: number, k: number): number {
  const b = channels(to);
  return channels(from).reduce((out, v, i) => (out << 8) | Math.round(v + (b[i]! - v) * k), 0);
}
