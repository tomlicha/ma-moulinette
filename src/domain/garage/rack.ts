import type { Piece } from '../progress/wardrobe/pieces';

/** Le maillot d'origine (render/core/asset-contract.ts : DEFAULT_FINISH.jersey). */
const ORIGIN = 0x5be3c9;

/**
 * Les maillots pendus dans la penderie du garage (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : les
 * couleurs des maillots qu'on possède, dans l'ordre, sans doublon, `max` au plus ; sans maillot à soi, celui d'origine.
 */
export function rackColors(owned: readonly Piece[], max = 4): number[] {
  const colors: number[] = [];
  for (const p of owned) {
    const c = p.slot === 'jersey' ? p.paint.jersey?.color : undefined;
    if (c !== undefined && !colors.includes(c)) colors.push(c);
  }
  return colors.length ? colors.slice(0, max) : [ORIGIN];
}
