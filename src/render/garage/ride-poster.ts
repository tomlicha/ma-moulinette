/**
 * Les affiches du mur de droite (docs/superpowers/specs/2026-12-30-sorties-au-mur-design.md) : une sortie, dont la montagne
 * est la séance (ou le relief du parcours pour une balade libre), ou « Proposer une sortie ». La même sortie, avec ses
 * `details`, fait l'image à partager (1080 × 1440). Le dessin seul.
 */

import { tr } from '../../shared/i18n/tr';
import { posterPalette, type PosterPalette } from './poster-art';
import type { Mount } from './session-mounts';

export type PosterArt = { kind: 'session'; mounts: readonly Mount[] } | { kind: 'course'; relief: readonly number[] };
export type WallPoster =
  | { kind: 'ride'; courseId: string; art: PosterArt; title: string; when: string; badge?: string | undefined; cancelled: boolean; details?: PosterDetails }
  | { kind: 'propose' };

/** Ce que l'image à partager dit en plus : le parcours et la durée, et qui organise. */
export interface PosterDetails {
  info: string;
  by: string;
}

export const WALL_POSTER_SIZE = { w: 700, h: 980 } as const;
export const SHARE_POSTER_SIZE = { w: 1080, h: 1440 } as const;

const PAPER = '#fbf1dc';
const RED = '#b3261e';
const INK = '#14171a';
const SANS = '"Barlow Condensed", "Arial Narrow", sans-serif';
type Box = { x: number; y: number; w: number; h: number };
/** Où vont l'illustration, le titre et le jour, dans une affiche large de 700 ; l'image à partager est plus trapue. */
const WALL = { art: { x: 30, y: 30, w: 640, h: 600 }, titleY: 752, whenY: 912 } as const;
const SHARE = { art: { x: 30, y: 30, w: 640, h: 480 }, titleY: 600, whenY: 722 } as const;
const TITLE_SIZE = 86;
const TITLE_MIN = 56;

const font = (g: CanvasRenderingContext2D, size: number) => {
  g.font = `700 ${size}px ${SANS}`;
};

export async function drawWallPoster(c: HTMLCanvasElement, p: WallPoster): Promise<void> {
  await globalThis.document?.fonts?.load(`700 ${TITLE_SIZE}px "Barlow Condensed"`).catch(() => undefined);
  const g = c.getContext('2d')!;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (p.kind === 'propose') propose(g, c);
  else {
    // Tout est mesuré pour 700 de large : l'image à partager est le même dessin, agrandi.
    const k = c.width / WALL_POSTER_SIZE.w;
    g.save();
    g.scale(k, k);
    ride(g, p, p.details ? SHARE : WALL);
    g.restore();
  }
  g.textAlign = 'left';
}

function propose(g: CanvasRenderingContext2D, c: HTMLCanvasElement): void {
  g.save();
  g.strokeStyle = RED;
  g.lineWidth = 6;
  g.setLineDash([22, 18]);
  g.strokeRect(36, 36, c.width - 72, c.height - 72);
  g.restore();
  // Une pastille pleine : au repos, de biais, c'est elle qu'on voit.
  g.fillStyle = RED;
  g.beginPath();
  g.arc(c.width / 2, c.height * 0.34, c.width * 0.27, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = PAPER;
  font(g, 360);
  g.fillText('+', c.width / 2, c.height * 0.34);
  g.fillStyle = RED;
  font(g, 92);
  [tr('PROPOSER'), tr('UNE SORTIE')].forEach((line, i) => g.fillText(line, c.width / 2, c.height * 0.68 + i * 96));
}

function ride(g: CanvasRenderingContext2D, p: Extract<WallPoster, { kind: 'ride' }>, at: { art: Box; titleY: number; whenY: number }): void {
  const width = WALL_POSTER_SIZE.w;
  const maxW = width - 60;
  g.save();
  g.beginPath();
  g.rect(at.art.x, at.art.y, at.art.w, at.art.h);
  g.clip();
  g.translate(at.art.x, at.art.y);
  landscape(g, posterPalette(p.courseId), p.art, at.art);
  g.restore();

  const line = (text: string, y: number, size: number, color: string) => {
    g.fillStyle = color;
    font(g, size);
    squeeze(g, text, width / 2, y, maxW);
  };
  const title = titleLines(g, p.title.toUpperCase(), maxW);
  const top = at.titleY - (title.text.length * title.size) / 2;
  title.text.forEach((text, i) => line(text, top + (i + 0.5) * title.size, title.size, INK));
  line(p.when.toUpperCase(), at.whenY, 58, RED);
  if (p.details) {
    line(p.details.info.toUpperCase(), 786, 40, INK);
    line(p.details.by, 836, 36, INK);
    line('MA MOULINETTE', 892, 30, RED);
  }
  if (p.badge) badge(g, p.badge, at.art);
  if (p.cancelled) cancelled(g, width, at.art);
}

/** Deux lignes au plus, réduites autant qu'il faut jusqu'à la taille lisible ; au-delà, coupées d'un « … ». */
function titleLines(g: CanvasRenderingContext2D, title: string, maxW: number): { text: string[]; size: number } {
  const wrap = (size: number) => {
    font(g, size);
    const lines: string[] = [];
    for (const word of title.split(/\s+/)) {
      const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && g.measureText(longer).width <= maxW) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return lines;
  };
  for (let size = TITLE_SIZE; size >= TITLE_MIN; size -= 4) {
    const lines = wrap(size);
    if (lines.length <= 2 && lines.every((l) => g.measureText(l).width <= maxW)) return { text: lines, size };
  }
  const [first = '', ...rest] = wrap(TITLE_MIN);
  if (!rest.length) return { text: [first], size: TITLE_MIN };
  let second = rest.join(' ');
  while (second.length > 1 && g.measureText(`${second}…`).width > maxW) second = second.slice(0, -1).trimEnd();
  return { text: [first, rest.length > 1 || second !== rest[0] ? `${second}…` : second], size: TITLE_MIN };
}

/** Écrit centré ; plus large que `maxW`, resserré. */
function squeeze(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number): void {
  const w = g.measureText(text).width;
  if (w <= maxW) return g.fillText(text, x, y);
  g.save();
  g.translate(x, y);
  g.scale(maxW / w, 1);
  g.fillText(text, 0, 0);
  g.restore();
}

function badge(g: CanvasRenderingContext2D, text: string, art: Box): void {
  font(g, 48);
  const h = 76;
  const w = Math.min(art.w - 40, g.measureText(text).width + 52);
  const [x, y] = [art.x + 20, art.y + 20];
  g.fillStyle = INK;
  g.beginPath();
  g.arc(x + h / 2, y + h / 2, h / 2, Math.PI / 2, Math.PI * 1.5);
  g.arc(x + w - h / 2, y + h / 2, h / 2, -Math.PI / 2, Math.PI / 2);
  g.closePath();
  g.fill();
  g.fillStyle = '#fff';
  squeeze(g, text, x + w / 2, y + h / 2 + 2, w - 40);
}

function cancelled(g: CanvasRenderingContext2D, width: number, art: Box): void {
  g.save();
  g.translate(width / 2, art.y + art.h / 2);
  g.rotate(-0.22);
  g.fillStyle = INK;
  g.fillRect(-width, -70, 2 * width, 140);
  g.fillStyle = '#fff';
  font(g, 110);
  g.fillText(tr('ANNULÉE'), 0, 4);
  g.restore();
}

type Point = readonly [number, number];

function path(g: CanvasRenderingContext2D, points: readonly Point[]): void {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

/** La crête de la montagne et ses neiges, d'après la séance ou le relief. */
function ridge(art: PosterArt, { w, h }: Box): { line: Point[]; caps: { x0: number; x1: number; top: number; depth: number }[] } {
  const [base, amp] = [h * 0.74, h * 0.52];
  const across = (x: number) => w * 0.04 + w * 0.92 * x;
  const caps: { x0: number; x1: number; top: number; depth: number }[] = [];
  const inner: Point[] = [];
  if (art.kind === 'session') {
    for (const m of art.mounts) {
      inner.push(...m.points.map(([x, y]) => [across(x), base - amp * y] as const));
      if (!m.snow) continue;
      const height = amp * Math.max(...m.points.map((p) => p[1]));
      const [first, last] = [across(m.points[0]![0]), across(m.points.at(-1)![0])];
      const half = Math.max((last - first) / 2, w * 0.03);
      caps.push({ x0: (first + last) / 2 - half, x1: (first + last) / 2 + half, top: base - height, depth: height * 0.2 });
    }
  } else if (art.relief.length > 1) {
    inner.push(...art.relief.map((v, i) => [across(i / (art.relief.length - 1)), base - amp * (0.06 + 0.9 * v)] as const));
    const peak = inner.reduce((a, b) => (b[1] < a[1] ? b : a));
    caps.push({ x0: peak[0] - w * 0.2, x1: peak[0] + w * 0.2, top: peak[1], depth: amp * 0.22 });
  }
  const foot = base - amp * 0.04;
  return { line: [[-8, foot], ...inner, [w + 8, foot], [w + 8, h], [-8, h]], caps };
}

/** Le paysage, dans le repère de l'illustration : ciel, soleil, montagne et son ombre, collines, route en lacets, sapins. */
function landscape(g: CanvasRenderingContext2D, pal: PosterPalette, art: PosterArt, box: Box): void {
  const { w, h } = box;
  const sky = g.createLinearGradient(0, 0, 0, h);
  [0, 0.45, 0.75].forEach((stop, i) => sky.addColorStop(stop, pal.sky[i]!));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = pal.theme === 'night' ? '#f4f1ff' : '#fff0c4';
  g.beginPath();
  g.arc(w * 0.14, h * 0.16, h * 0.085, 0, Math.PI * 2);
  g.fill();

  const { line, caps } = ridge(art, box);
  g.fillStyle = pal.ridges[0];
  g.save();
  g.globalAlpha = 0.42;
  g.translate(w * 0.07, -h * 0.045);
  path(g, line);
  g.fill();
  g.restore();
  path(g, line);
  g.fill();
  g.save();
  path(g, line);
  g.clip();
  g.fillStyle = '#fff6e0';
  for (const { x0, x1, top, depth } of caps) {
    const low = top + depth;
    const zig = Array.from({ length: 7 }, (_, i) => [x1 - ((x1 - x0) * i) / 6, low + depth * (i % 2 ? 0.45 : -0.25)] as const);
    path(g, [[x0, top - h], [x1, top - h], ...zig]);
    g.fill();
  }
  g.restore();

  g.fillStyle = pal.ridges[1];
  g.beginPath();
  g.moveTo(0, h * 0.76);
  g.bezierCurveTo(w * 0.25, h * 0.7, w * 0.45, h * 0.78, w * 0.65, h * 0.75);
  g.bezierCurveTo(w * 0.82, h * 0.72, w * 0.92, h * 0.73, w, h * 0.75);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.fill();
  g.fillStyle = pal.ridges[2];
  g.beginPath();
  g.moveTo(0, h * 0.88);
  g.bezierCurveTo(w * 0.3, h * 0.82, w * 0.55, h * 0.93, w, h * 0.84);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.fill();

  g.fillStyle = PAPER;
  g.beginPath();
  g.moveTo(w * 0.3, h);
  g.bezierCurveTo(w * 0.42, h * 0.9, w * 0.74, h * 0.92, w * 0.66, h * 0.84);
  g.bezierCurveTo(w * 0.6, h * 0.79, w * 0.44, h * 0.8, w * 0.52, h * 0.76);
  g.lineTo(w * 0.54, h * 0.76);
  g.bezierCurveTo(w * 0.5, h * 0.795, w * 0.66, h * 0.785, w * 0.76, h * 0.845);
  g.bezierCurveTo(w * 0.92, h * 0.94, w * 0.56, h * 0.93, w * 0.56, h);
  g.fill();

  const size = h * 0.055;
  g.fillStyle = pal.ridges[2];
  for (const [x, y, k] of [[0.1, 0.86, 1.2], [0.19, 0.875, 1], [0.88, 0.83, 1.1], [0.8, 0.815, 0.8]] as const) {
    const s = size * k;
    path(g, [[w * x - s * 0.55, h * y], [w * x, h * y - s * 1.6], [w * x + s * 0.55, h * y]]);
    g.fill();
  }
}
