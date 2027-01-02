import * as THREE from 'three/webgpu';

/**
 * Le tricot de la chaussette, en gris : multiplié à la couleur de chaque matière, il donne les côtes du revers et de la
 * jambe, la maille ajourée du pied, le maintien de la voûte et les plis de la cheville, sans toucher à la silhouette.
 * Coordonnées : `u`, la coupe le long de la chaussette (0 : bord du revers), et `a`, l'angle autour (+90° : dessus).
 */
const WIDTH = 512;
const HEIGHT = 1024;

const wave = (x: number) => 0.5 + 0.5 * Math.cos(x);
const band = (u: number, from: number, to: number, soft = 0.04) => THREE.MathUtils.smoothstep(u, from - soft, from + soft) * (1 - THREE.MathUtils.smoothstep(u, to - soft, to + soft));
const dip = (x: number, width: number) => Math.exp(-((x / width) ** 2));

/** L'éclat du tricot en (u, a), de 0 à 1. */
export function knitShade(u: number, a: number): number {
  const s = Math.sin(a);
  const cuff = band(u, -1, 1);
  // La jambe côtelée finit sur une couture en biais, plus basse sur le cou-de-pied que derrière.
  const panel = 4.6 + 0.55 * Math.max(0, s);
  const leg = band(u, 1.05, panel, 0.05);
  const foot = THREE.MathUtils.smoothstep(u, panel - 0.05, panel + 0.05);
  // Le maintien de la voûte, redressé : plus avancé sous le pied que dessus.
  const from = 8.55 - 0.25 * s;
  const to = 9.85 - 0.15 * s;
  const arch = band(u, from, to);
  const edge = dip(u - from, 0.06) + dip(u - to, 0.06);
  const seam = dip(u - panel, 0.045);
  const mesh = wave(a * 56) * wave(u * Math.PI * 12);
  const creases = (dip(u - 4.1, 0.09) + dip(u - 4.55, 0.11) * 0.8) * Math.max(0, s) ** 2;
  // Le grain : sans lui, la maille a l'air d'un plastique lisse.
  const grain = ((Math.sin(a * 173.3 + u * 97.1) * 43758.5453) % 1) * 0.025;
  const shade =
    1 -
    0.1 * cuff * wave(a * 72) -
    0.2 * leg * wave(a * 32) ** 3 -
    0.13 * foot * (1 - arch) * mesh -
    0.06 * arch -
    0.14 * arch * wave(u * Math.PI * 14) -
    0.24 * edge -
    0.18 * seam -
    0.16 * creases -
    Math.abs(grain);
  return THREE.MathUtils.clamp(shade, 0, 1);
}

/** La texture du tricot, pour des UV `(a / 2π, u / end)`. */
export function knitTexture(end: number): THREE.DataTexture {
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) {
      const v = Math.round(255 * knitShade(((y + 0.5) / HEIGHT) * end, ((x + 0.5) / WIDTH) * Math.PI * 2));
      data.set([v, v, v, 255], (y * WIDTH + x) * 4);
    }
  const texture = new THREE.DataTexture(data, WIDTH, HEIGHT);
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
