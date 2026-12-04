/** Les calculs de couleur des dessins de la montée. */

export const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

const channels = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));

/** Éclaircit (`amount` > 0) ou assombrit (< 0) une couleur « #rrggbb ». */
export function shade(colour: string, amount: number): string {
  const target = amount > 0 ? 255 : 0;
  const t = Math.abs(amount);
  return `#${channels(colour).map((v) => Math.round(v + (target - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Clarté perçue, de 0 (noir) à 1 (blanc). */
export function luminance(colour: string): number {
  const [r, g, b] = channels(colour) as [number, number, number];
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
