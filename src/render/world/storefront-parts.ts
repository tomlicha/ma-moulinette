import * as THREE from 'three/webgpu';
import type { ShopKind } from '../../domain/course/courses/montreal-city';
import { blockText } from './block-letters';
import { box, paint, pane } from './part-shapes';

/**
 * La devanture d'un commerce : vitrine et porte vitrée, auvent de couleur et enseigne. Repère d'une pièce de façade :
 * au pied, sur le mur, `+z` vers la rue. L'enseigne dit la sorte de commerce, jamais un nom.
 */

const GLASS = 0x34556f;
const SHINE = 0x7fa9c4;
const INSIDE = 0xf6d98c;

interface Look {
  word: string;
  /** Taille d'une case de lettre, en m. */
  cell: number;
  frame: number;
  awning: number;
  stripe: number;
  board: number;
  letters: number;
}

const LOOKS: Record<ShopKind, Look> = {
  depanneur: { word: 'DÉPANNEUR', cell: 0.1, frame: 0x8d2b2b, awning: 0xd63a32, stripe: 0xf7f1e3, board: 0xfbd23c, letters: 0xa81f1f },
  cafe: { word: 'CAFÉ', cell: 0.1, frame: 0x2f5a46, awning: 0x2f7d5b, stripe: 0xf1e6cc, board: 0x1f3d31, letters: 0xf7f1e3 },
  resto: { word: 'RESTO', cell: 0.12, frame: 0x5a3b30, awning: 0x7d2f4a, stripe: 0xe9c46a, board: 0x3a2320, letters: 0xf6d98c },
};

const HALF = 2.25;
const AWNING_Y = 2.15;
const AWNING_OUT = 0.75;
const BOARD_Y = 2.2;
const BOARD_H = 0.72;

export function shopfront(kind: ShopKind): THREE.BufferGeometry[] {
  const look = LOOKS[kind];
  // Le bas descend sous le sol : un trottoir en pente ne laisse pas de jour.
  const parts = [box(2 * HALF, AWNING_Y + 0.3, 0.06, 0, -0.3, 0.03, look.frame)];
  // Deux vitrines éclairées de part et d'autre de la porte.
  for (const x of [-1.38, 1.38]) {
    parts.push(pane(1.55, 1.45, x, 0.45, 0.07, GLASS), pane(1.3, 0.3, x, 0.6, 0.08, INSIDE), pane(0.12, 1.3, x - 0.45, 0.53, 0.09, SHINE), pane(0.05, 1.45, x, 0.45, 0.1, look.frame));
  }
  parts.push(pane(0.86, 1.9, 0, 0.05, 0.07, GLASS), pane(0.1, 1.6, -0.22, 0.2, 0.08, SHINE), box(0.06, 0.3, 0.05, 0.3, 0.9, 0.1, look.stripe));
  // L'auvent : des lés inclinés de deux couleurs.
  const strips = 9;
  const w = (2 * HALF) / strips;
  for (let k = 0; k < strips; k++) {
    const lip = new THREE.BoxGeometry(w, 0.05, AWNING_OUT).rotateX(0.32).translate(-HALF + (k + 0.5) * w, AWNING_Y - 0.1, AWNING_OUT / 2);
    parts.push(paint(lip, k % 2 ? look.stripe : look.awning));
  }
  // L'enseigne, au-dessus de l'auvent.
  parts.push(box(2 * HALF, BOARD_H, 0.08, 0, BOARD_Y, 0.08, look.board));
  const { cells, width } = blockText(look.word);
  // Le haut de la rangée 0 : cinq rangées centrées, ou sept avec l'accent.
  const top = BOARD_Y + BOARD_H / 2 + (look.word.includes('É') ? 1.5 : 2.5) * look.cell;
  for (const [col, row] of cells) parts.push(pane(look.cell, look.cell, (col - (width - 1) / 2) * look.cell, top - (row + 1) * look.cell, 0.13, look.letters));
  return parts;
}
