import type { Logo } from '../../domain/progress/wardrobe/pieces';

/**
 * Les dessins des combinaisons de triathlon, tracés sur des canevas. France : le pourtour d'hexagones qui se défont de
 * la ceinture vers la poitrine, le devant, le dos avec le nom du cycliste, les manches aux coups de pinceau. Dynamos : un
 * dégradé violet qui s'embrase vers la ceinture, le nom du club sur la poitrine, dans le dos et sur les cuisses. Des
 * fonctions pures sur un contexte 2D, sans dépendre de three ; `suit-print.ts` les pose sur le personnage.
 * Dans chaque canevas, le haut est le col (ou l'épaule), et les zones laissées transparentes montrent la couleur du maillot.
 */

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Picture = CanvasImageSource & { width: number; height: number };

export type SuitLogo = Extract<Logo, `tri-${string}`>;
export const isSuit = (logo: Logo | undefined): logo is SuitLogo => logo === 'tri-france' || logo === 'tri-dynamos';

export const NAVY = '#15245c';
const STYLE = { top: '#1c3f9a', end: '#d3222e' } as const;
/** La police des noms imprimés (chargée par `preloadSuit`). */
const FAMILY = '"Barlow Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';

export const SIZES = {
  around: { width: 1024, height: 640 },
  front: { width: 512, height: 640 },
  back: { width: 512, height: 640 },
  sleeve: { width: 512, height: 256 },
  /** Le côté d'une cuisse : de gauche à droite comme on la regarde, de la hanche (en haut) au genou. */
  thigh: { width: 128, height: 512 },
  /** Le revers de jambe : le tour de la cuisse, de la hanche (en haut) au genou. */
  cuff: { width: 256, height: 64 },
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
  const family = FAMILY;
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

/** Une manche : de l'épaule (en haut) à la manche (en bas), la couleur du pays se défait en coups de pinceau qui laissent voir le blanc. */
export function drawSleeve(ctx: Ctx): void {
  const { width: W, height: H } = SIZES.sleeve;
  const style = STYLE;
  const rnd = seeded(11);
  ctx.clearRect(0, 0, W, H);
  // Où la couleur d'en haut s'arrête, et où celle d'en bas reprend (en part de la hauteur).
  const solidTop = 0.3;
  const solidEnd = 0.74;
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
    ctx.fillStyle = style.end;
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + stripe, H);
    ctx.lineTo(x + stripe, endStart * H);
    ctx.lineTo(x + stripe / 2, endStart * H - tip);
    ctx.lineTo(x, endStart * H);
    ctx.closePath();
    ctx.fill();
    x += stripe + (rnd() < 0.3 ? 2 + rnd() * 6 : 0);
  }
}

/* ---------- Dynamos : dégradé violet qui s'embrase vers la ceinture, noir, nom du club en blanc ---------- */

export const DYNAMOS_BLACK = '#0d0b12';
/** Le recouvrement du côté du cuissard : plus sombre que lui, car il n'a pas l'occlusion cuite du modèle, qui assombrit le cuissard. */
const DYNAMOS_COVER = '#0d0b12';
const WHITE = '#f8f5fc';

type Rgb = readonly [number, number, number];
const WHITE_GLOW: Rgb = [250, 244, 255];
const LILAC: Rgb = [176, 156, 224];
const PINK: Rgb = [236, 160, 214];
const ORANGE: Rgb = [246, 96, 38];
const AMBER: Rgb = [255, 170, 60];

const rgba = (c: Rgb, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/**
 * Une tache de couleur molle : une ellipse de centre (`cx`, `cy`) et de demi-axes `rx`, `ry` (px), pleine au centre,
 * fondue jusqu'au bord. `wrap` la répète d'un bord à l'autre du canevas, pour un dessin qui fait le tour.
 */
function glow(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, color: Rgb, alpha: number, wrap = false): void {
  const W = ctx.canvas.width;
  for (const dx of wrap ? [-W, 0, W] : [0]) {
    ctx.save();
    ctx.translate(cx + dx, cy);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(0.5, rgba(color, alpha * 0.6));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
}

/** Le grain du tissu imprimé : des points clairs et sombres semés au hasard (toujours les mêmes). */
function grain(ctx: Ctx, seed: number, dots: number): void {
  const { width: W, height: H } = ctx.canvas;
  const rnd = seeded(seed);
  for (const style of ['rgba(255,255,255,0.08)', 'rgba(25,10,50,0.08)']) {
    ctx.fillStyle = style;
    for (let i = 0; i < dots; i++) ctx.fillRect(rnd() * W, rnd() * H, 1.6, 1.6);
  }
}

/** Un fond en dégradé vertical : `stops` va du haut (0) au bas (1) du canevas. */
function verticalFill(ctx: Ctx, stops: readonly (readonly [number, string])[]): void {
  const { width: W, height: H } = ctx.canvas;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/**
 * Un mot en lettres blanches, étiré pour remplir la boîte de centre (`cx`, `cy`), de largeur `width` et de hauteur de
 * capitales `height` : le nom du club est un grotesque gras et large, plus large que la police condensée du cycliste.
 */
function drawWordmark(ctx: Ctx, text: string, cx: number, cy: number, width: number, height: number): void {
  const size = height / 0.7;
  ctx.font = `800 ${size}px ${FAMILY}`;
  const natural = ctx.measureText(text).width || width;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(width / natural, 1);
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/**
 * Le pourtour du buste, d'un seul tenant : violet au col, deux grandes taches blanches aux épaules, des flammes orange
 * qui montent de la ceinture. Le devant est au milieu du canevas, le dos aux deux bords (les taches s'y raccordent).
 */
export function drawDynamosAround(ctx: Ctx): void {
  const { width: W, height: H } = SIZES.around;
  verticalFill(ctx, [[0, '#7864b4'], [0.3, '#7a66b8'], [0.58, '#8468bd'], [0.74, '#b866a8'], [0.88, '#f2703a'], [1, '#f85f26']]);
  // Devant : les taches blanches des deux épaules, un reflet rose de chaque côté du zip.
  glow(ctx, 0.41 * W, 0.2 * H, 0.09 * W, 0.18 * H, WHITE_GLOW, 1);
  glow(ctx, 0.61 * W, 0.22 * H, 0.085 * W, 0.18 * H, WHITE_GLOW, 1);
  glow(ctx, 0.36 * W, 0.58 * H, 0.06 * W, 0.2 * H, LILAC, 0.7);
  glow(ctx, 0.64 * W, 0.6 * H, 0.06 * W, 0.2 * H, PINK, 0.7);
  // Les flammes : une grande au milieu du ventre, deux plus petites autour, une de chaque côté.
  glow(ctx, 0.5 * W, 0.98 * H, 0.085 * W, 0.34 * H, ORANGE, 1);
  glow(ctx, 0.45 * W, 0.94 * H, 0.05 * W, 0.24 * H, AMBER, 0.8);
  glow(ctx, 0.58 * W, 0.95 * H, 0.055 * W, 0.28 * H, ORANGE, 0.95);
  glow(ctx, 0.64 * W, 0.84 * H, 0.03 * W, 0.16 * H, AMBER, 0.7);
  glow(ctx, 0.31 * W, 0.97 * H, 0.07 * W, 0.24 * H, ORANGE, 0.95);
  glow(ctx, 0.71 * W, 0.97 * H, 0.07 * W, 0.24 * H, ORANGE, 0.95);
  // Dos : une nappe rose et une volute blanche entre les omoplates, des flammes basses.
  glow(ctx, 0, 0.3 * H, 0.11 * W, 0.22 * H, PINK, 0.75, true);
  glow(ctx, 0.015 * W, 0.34 * H, 0.06 * W, 0.17 * H, WHITE_GLOW, 0.7, true);
  glow(ctx, 0.12 * W, 0.2 * H, 0.06 * W, 0.15 * H, LILAC, 0.7, true);
  glow(ctx, 0, 0.98 * H, 0.1 * W, 0.26 * H, ORANGE, 0.95, true);
  // Le col, noir.
  ctx.fillStyle = DYNAMOS_BLACK;
  ctx.fillRect(0, 0, W, 0.03 * H);
  grain(ctx, 5, 26000);
}

/** Le devant : la fermeture éclair noire du col au milieu du ventre, le nom du club sur la poitrine, côté gauche du cycliste (à droite sur l'image). */
export function drawDynamosFront(ctx: Ctx): void {
  const { width: W, height: H } = ctx.canvas;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = DYNAMOS_BLACK;
  ctx.fillRect(W / 2 - 0.0068 * W, 0.06 * H, 0.0137 * W, 0.74 * H);
  ctx.fillStyle = '#3b3548';
  ctx.fillRect(W / 2 - 0.002 * W, 0.06 * H, 0.004 * W, 0.74 * H);
  drawWordmark(ctx, 'DYNAMOS', 0.665 * W, 0.28 * H, 0.27 * W, 0.04 * H);
}

/** Le dos : le nom du club en grand entre les omoplates, celui du cycliste en dessous. */
export function drawDynamosBack(ctx: Ctx, _logo: Picture | undefined, name: string): void {
  const { width: W, height: H } = ctx.canvas;
  ctx.clearRect(0, 0, W, H);
  drawWordmark(ctx, 'DYNAMOS', 0.5 * W, 0.17 * H, 0.62 * W, 0.085 * H);
  const text = name.trim().toUpperCase();
  if (text) {
    const room = W * 0.42;
    let size = W * 0.078;
    ctx.font = `800 ${size}px ${FAMILY}`;
    const wide = ctx.measureText(text).width;
    if (wide > room) {
      size = Math.max(W * 0.027, Math.floor((size * room) / wide));
      ctx.font = `800 ${size}px ${FAMILY}`;
    }
    ctx.fillStyle = WHITE;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, H * 0.31);
  }
  // Les partenaires du club, en petit sur le bas du dos (la poche).
  drawWordmark(ctx, 'NATATION PLUS', 0.36 * W, 0.66 * H, 0.26 * W, 0.016 * H);
  drawWordmark(ctx, 'CCR', 0.66 * W, 0.66 * H, 0.1 * W, 0.022 * H);
}

/** Une manche : de l'épaule (en haut) au revers, un violet qui blanchit puis rosit et passe à l'orange. */
export function drawDynamosSleeve(ctx: Ctx): void {
  const { width: W, height: H } = SIZES.sleeve;
  verticalFill(ctx, [[0, '#7864b4'], [0.3, '#8672bd'], [0.55, '#a68ccd'], [0.72, '#d6729a'], [0.87, '#f4702f'], [1, '#f78a2a']]);
  glow(ctx, 0.28 * W, 0.3 * H, 0.2 * W, 0.22 * H, WHITE_GLOW, 0.55, true);
  glow(ctx, 0.78 * W, 0.4 * H, 0.14 * W, 0.18 * H, WHITE_GLOW, 0.4, true);
  glow(ctx, 0.5 * W, 1.02 * H, 0.3 * W, 0.42 * H, ORANGE, 0.95, true);
  glow(ctx, 0.12 * W, 0.92 * H, 0.1 * W, 0.2 * H, AMBER, 0.8, true);
  grain(ctx, 9, 5000);
}

/** Le côté d'une cuisse : le nom du club, lu de la hanche vers le genou, au-dessus du revers de jambe. */
export function drawDynamosThigh(ctx: Ctx): void {
  const { width: W, height: H } = ctx.canvas;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W * 0.5, H * 0.68);
  ctx.rotate(Math.PI / 2);
  drawWordmark(ctx, 'DYNAMOS', 0, 0, H * 0.5, W * 0.31);
  ctx.restore();
}

/** Le revers de jambe, qui fait le tour de la cuisse : du haut (côté hanche) au bas (côté genou), du lilas clair au violet, avec un éclat rose. */
export function drawDynamosCuff(ctx: Ctx): void {
  const { width: W, height: H } = ctx.canvas;
  verticalFill(ctx, [[0, '#c4b0ea'], [0.45, '#a88ad8'], [1, '#8e56c0']]);
  glow(ctx, 0.2 * W, 0.3 * H, 0.2 * W, 0.7 * H, PINK, 0.85, true);
  glow(ctx, 0.62 * W, 0.2 * H, 0.14 * W, 0.6 * H, WHITE_GLOW, 0.8, true);
  glow(ctx, 0.88 * W, 0.95 * H, 0.18 * W, 0.7 * H, [168, 70, 186], 0.8, true);
  grain(ctx, 13, Math.round(W * H * 0.11));
}

/** Ce qu'une combinaison dessine, canevas par canevas ; `legCover` recouvre la bande de la couleur du maillot sur le côté du cuissard. */
export interface SuitArt {
  around(ctx: Ctx): void;
  front(ctx: Ctx, logo: Picture | undefined): void;
  back(ctx: Ctx, logo: Picture | undefined, name: string): void;
  sleeve(ctx: Ctx): void;
  legCover: string;
  /** Un dessin sur le côté extérieur de chaque cuisse, s'il y en a un. */
  thigh?(ctx: Ctx): void;
  /** Le revers de jambe, imprimé sur toute la bande, s'il y en a un. */
  cuff?(ctx: Ctx): void;
  /** La taille des canevas, quand elle diffère de `SIZES` : les lettres d'un nom de club veulent plus de pixels que des dégradés. */
  sizes?: Partial<Record<keyof typeof SIZES, { width: number; height: number }>>;
  /** Part de la couleur imprimée qui brille d'elle-même (0 : le tissu ne prend que la lumière) : les couleurs vives d'une impression sublimée. */
  emissive?: number;
}

/** Dynamos : le texte (poitrine, dos, cuisses) est net à toute distance, les dégradés se contentent de peu. */
export const DYNAMOS_SIZES = { front: { width: 1024, height: 1280 }, back: { width: 1024, height: 1280 }, thigh: { width: 256, height: 1024 }, cuff: { width: 512, height: 128 } } as const;

export const SUIT_ART: Record<SuitLogo, SuitArt> = {
  'tri-france': { around: drawHexBand, front: drawFront, back: drawBack, sleeve: drawSleeve, legCover: NAVY },
  'tri-dynamos': { around: drawDynamosAround, front: drawDynamosFront, back: drawDynamosBack, sleeve: drawDynamosSleeve, legCover: DYNAMOS_COVER, thigh: drawDynamosThigh, cuff: drawDynamosCuff, sizes: DYNAMOS_SIZES, emissive: 0.3 },
};
