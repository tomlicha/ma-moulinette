import * as THREE from 'three/webgpu';
import { Kit } from './places';

/**
 * Les cadeaux de Noël au bord des routes : des boîtes à couvercle débordant, ficelées d'un ruban en croix et coiffées
 * d'un nœud à deux boucles. Vus en roulant, à quelques mètres : la silhouette (couvercle, nœud) compte avant le détail.
 */

/** Hauteur d'un couvercle, en m. */
export const LID_M = 0.16;
/** Le bas des boîtes, sous le sol : elles ne flottent pas dans une pente. */
const SUNK_M = 0.3;

/** Un tas : `w` × `d` au sol, `h` de caisse hors sol, `bow` le rayon d'une boucle du nœud. */
export const GIFT_BOXES = [
  { x: 0, z: 0, yaw: 0.2, w: 0.9, d: 0.9, h: 0.72, bow: 0.24, paper: 0xd9363b, lid: 0xe8494c, ribbon: 0xffd23f },
  { x: 1, z: 0.35, yaw: -0.5, w: 0.75, d: 0.6, h: 0.36, bow: 0.17, paper: 0x3b82d6, lid: 0x5197e6, ribbon: 0xf5f2ea },
  { x: -0.3, z: 0.98, yaw: 0.55, w: 0.54, d: 0.54, h: 0.74, bow: 0.17, paper: 0x2fae66, lid: 0x44c27a, ribbon: 0xd9363b },
];

type GiftBox = (typeof GIFT_BOXES)[number];

/** Une boîte posée à l'origine. */
function box({ w, d, h, bow, paper, lid, ribbon }: GiftBox): Kit {
  const k = new Kit();
  const lw = w * 1.1;
  const ld = d * 1.1;
  const rw = Math.min(w, d) * 0.18;
  k.box(w, h + SUNK_M, d, 0, -SUNK_M, 0, paper);
  k.box(lw, LID_M, ld, 0, h, 0, lid);
  // Le ruban en croix, à peine en saillie de la caisse puis du couvercle. Une branche est un cheveu plus haute que
  // l'autre : deux faces au même niveau scintilleraient.
  k.box(rw, h + SUNK_M, d + 0.03, 0, -SUNK_M, 0, ribbon);
  k.box(w + 0.03, h + SUNK_M, rw, 0, -SUNK_M, 0, ribbon);
  k.box(rw, LID_M + 0.02, ld + 0.03, 0, h, 0, ribbon);
  k.box(lw + 0.03, LID_M + 0.025, rw, 0, h, 0, ribbon);
  const top = h + LID_M + 0.025;
  for (const side of [-1, 1]) {
    // Une boucle : un anneau debout, aplati, couché vers l'extérieur ; élargi en profondeur, c'est un ruban et non une anse.
    const loop = new THREE.TorusGeometry(bow * 0.78, bow * 0.25, 4, 10).scale(1.15, 0.7, 2.3).rotateZ(side * 0.4);
    k.add(loop, ribbon, side * bow * 0.9, top + bow * 0.66, 0);
    // Un pan qui retombe à plat sur le couvercle.
    const tail = new THREE.BoxGeometry(rw * 1.1, 0.035, bow * 0.9).translate(0, 0, bow * 0.8).rotateY(side * 0.6);
    k.add(tail, ribbon, 0, top, 0);
  }
  k.add(new THREE.IcosahedronGeometry(bow * 0.48, 0), ribbon, 0, top + bow * 0.36, 0);
  return k;
}

/** Trois cadeaux posés ensemble. */
export function gifts(): Kit {
  const k = new Kit();
  for (const b of GIFT_BOXES) k.place(box(b), b.x, 0, b.z, b.yaw);
  return k;
}
