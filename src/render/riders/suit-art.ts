import type { Logo } from '../../domain/progress/wardrobe/pieces';

/**
 * Les dessins de la combinaison de triathlon (France, Canada), tracés sur des canevas : le pourtour d'hexagones qui
 * se défont de la ceinture vers la poitrine, le devant, le dos avec le nom du cycliste, les manches aux coups de
 * pinceau. Des fonctions pures sur un contexte 2D, sans dépendre de three ; `suit-print.ts` les pose sur le personnage.
 * Dans chaque canevas, le haut est le col (ou l'épaule), et les zones laissées transparentes montrent le maillot blanc.
 */

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type SuitLogo = Extract<Logo, `tri-${string}`>;
export const isSuit = (logo: Logo | undefined): logo is SuitLogo => logo === 'tri-france' || logo === 'tri-canada';

export const NAVY = '#15245c';
const STYLES = {
  'tri-france': { top: '#1c3f9a', end: '#d3222e', leaf: false },
  'tri-canada': { top: '#d62128', end: '#d62128', leaf: true },
} as const;

export const SIZES = {
  around: { width: 1024, height: 640 },
  front: { width: 512, height: 640 },
  back: { width: 512, height: 640 },
  sleeve: { width: 512, height: 256 },
} as const;

/** Un aléa qui rend toujours les mêmes coups de pinceau : la combinaison est la même à chaque chargement. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Le pourtour d'hexagones : pleins à la ceinture, ils rapetissent et s'éparpillent vers la poitrine. Se raccorde d'un bord à l'autre. */
export function drawHexBand(ctx: Ctx): void {
  const { width: W, height: H } = SIZES.around;
  const cols = 44;
  const w = W / cols;
  const R = w / Math.sqrt(3); // rayon d'un hexagone à pointe en haut
  const rowH = R * 1.5;
  const rnd = seeded(7);
  /** Le haut de la bande, en part de la hauteur : au-delà, le maillot reste blanc. */
  const reach = 0.38;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = NAVY;
  for (let row = 0; ; row++) {
    const y = H - row * rowH; // la ceinture est en bas du canevas
    const v = (H - y) / H / reach;
    if (v > 1) break;
    // Part pleine d'un hexagone : tout près de la ceinture ils se touchent presque, puis ils rapetissent.
    const base = 1.08 - v * 1.1;
    for (let col = 0; col < cols; col++) {
      const x = (col + (row % 2 ? 0.5 : 0)) * w;
      const size = base + (rnd() - 0.5) * 0.55 * Math.min(1, v * 2.2);
      if (size < 0.18) continue;
      const r = R * Math.min(size, 0.94);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        const px = x + r * Math.cos(a);
        const py = y + r * Math.sin(a);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
}

/** Le logo, calé dans un cadre : centre (`cx`, `cy`) et largeur, en part du canevas. */
function drawLogo(ctx: Ctx, image: CanvasImageSource & { width: number; height: number }, cx: number, cy: number, width: number): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const dw = width * W;
  const dh = (dw * image.height) / image.width;
  ctx.drawImage(image, cx * W - dw / 2, cy * H - dh / 2, dw, dh);
}

/** Le devant : le logo sur la poitrine, côté gauche du cycliste (à droite sur l'image). */
export function drawFront(ctx: Ctx, logo: (CanvasImageSource & { width: number; height: number }) | undefined): void {
  const { width: W, height: H } = SIZES.front;
  ctx.clearRect(0, 0, W, H);
  if (logo) drawLogo(ctx, logo, 0.68, 0.37, 0.22);
}

/** Le dos : le logo entre les omoplates, le nom en dessous. */
export function drawBack(ctx: Ctx, logo: (CanvasImageSource & { width: number; height: number }) | undefined, name: string): void {
  const { width: W, height: H } = SIZES.back;
  ctx.clearRect(0, 0, W, H);
  if (logo) drawLogo(ctx, logo, 0.5, 0.2, 0.3);
  const text = name.trim().toUpperCase();
  if (!text) return;
  const family = '"Barlow Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  const room = W * 0.5;
  let size = 64;
  ctx.font = `800 ${size}px ${family}`;
  const wide = ctx.measureText(text).width;
  if (wide > room) {
    size = Math.max(18, Math.floor((size * room) / wide));
    ctx.font = `800 ${size}px ${family}`;
  }
  ctx.fillStyle = NAVY;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, H * 0.4);
}

/** Une feuille d'érable, contenue dans le carré [-1, 1] (le haut à y = -1). */
const LEAF: readonly (readonly [number, number])[] = [
  [0, -1], [0.17, -0.62], [0.34, -0.7], [0.29, -0.3], [0.6, -0.42], [0.54, -0.14], [0.97, -0.1], [0.72, 0.16], [0.8, 0.3], [0.2, 0.34], [0.06, 0.4], [0.06, 0.98],
];

/** Une manche : de l'épaule (en haut) à la manche (en bas), la couleur du pays se défait en coups de pinceau qui laissent voir le blanc. */
export function drawSleeve(ctx: Ctx, suit: SuitLogo): void {
  const { width: W, height: H } = SIZES.sleeve;
  const style = STYLES[suit];
  const rnd = seeded(suit === 'tri-france' ? 11 : 23);
  ctx.clearRect(0, 0, W, H);
  const canada = style.leaf;
  // Où la couleur d'en haut s'arrête, et où celle d'en bas reprend (en part de la hauteur).
  const solidTop = canada ? 0.58 : 0.3;
  const solidEnd = canada ? 2 : 0.74;
  for (let x = 0; x < W; ) {
    const stripe = 5 + rnd() * 16;
    const topEnd = solidTop + rnd() * 0.3;
    const endStart = solidEnd - rnd() * 0.24;
    const tip = H * (0.08 + rnd() * 0.3);
    ctx.fillStyle = style.top;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripe, 0);
    ctx.lineTo(x + stripe, topEnd * H);
    ctx.lineTo(x + stripe / 2, topEnd * H + tip);
    ctx.lineTo(x, topEnd * H);
    ctx.closePath();
    ctx.fill();
    if (endStart < 1) {
      ctx.fillStyle = style.end;
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(x + stripe, H);
      ctx.lineTo(x + stripe, endStart * H);
      ctx.lineTo(x + stripe / 2, endStart * H - tip);
      ctx.lineTo(x, endStart * H);
      ctx.closePath();
      ctx.fill();
    }
    x += stripe + (rnd() < 0.3 ? 2 + rnd() * 6 : 0);
  }
  if (canada) {
    // Quelques coups de pinceau rouges qui s'égarent dans le blanc du bas de la manche.
    for (let i = 0; i < 26; i++) {
      const x = rnd() * W;
      const y = H * (0.7 + rnd() * 0.3);
      ctx.fillStyle = style.top;
      ctx.fillRect(x, y, 1 + rnd() * 3, H * (0.04 + rnd() * 0.1));
    }
    // La feuille, sur le dessus du bras (à mi-tour de la couture sous le bras).
    const cx = W * 0.5;
    const cy = H * 0.34;
    const rx = W * 0.1;
    const ry = H * 0.25;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    LEAF.forEach(([x, y], k) => (k ? ctx.lineTo(cx + x * rx, cy + y * ry) : ctx.moveTo(cx + x * rx, cy + y * ry)));
    [...LEAF].reverse().forEach(([x, y]) => ctx.lineTo(cx - x * rx, cy + y * ry));
    ctx.closePath();
    ctx.fill();
  }
}
