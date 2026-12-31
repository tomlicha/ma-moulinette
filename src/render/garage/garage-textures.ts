/**
 * Ce qui est dessiné sur les objets du garage (docs/design/accueil-garage.md) : le tableau blanc (la séance au feutre),
 * l'affiche du parcours et l'écran de l'ordinateur. Chacun est un canevas 2D qui devient la texture d'un plan de la vue.
 * Le contenu arrive déjà calculé (textes, formes du profil) : rien ici ne connaît une séance.
 */

import { tr } from '../../shared/i18n/tr';
import { OBJECTS } from '../../domain/garage/layout';
import { posterPalette, type PosterPalette } from './poster-art';

/** La séance au tableau : le profil vient de `profileShapes` (chemins SVG dans un cadre `w` × `h`). */
export interface BoardContent {
  title: string;
  sub: string;
  shapes: { d: string; zone: string }[];
  frame: { w: number; h: number };
  /** Hauteur de la ligne de FTP dans ce cadre (0 en haut), si elle existe. */
  ftpY?: number;
}

/** Le tableau en entier : la séance (`null` : sortie libre) et ce qu'il dit de l'agenda. */
export interface BoardPage {
  session: BoardContent | null;
  /** Au-dessus du titre : « Aujourd’hui ». */
  kicker?: string;
  /** En bas : « puis mar. 29 : Seuil ». */
  next?: string;
}

/** La taille du canevas du tableau, au rapport de son plan (son cadre de 3 cm en moins). */
export function boardCanvasSize(): { w: number; h: number } {
  const { min, max } = OBJECTS.board;
  const w = 1024;
  return { w, h: Math.round((w * (max[1] - min[1] - 0.06)) / (max[0] - min[0] - 0.06)) };
}

/** La plaque du Hall of fame, à l'étage de la vitrine (garage-records.ts) : son canevas, au rapport de la plaque. */
export const RECORDS_PLAQUE = { w: 1024, h: 212 } as const;

export function drawRecordsPlaque(c: HTMLCanvasElement): void {
  const g = c.getContext('2d')!;
  const { width: W, height: H } = c;
  g.fillStyle = '#f6b91f';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = g.fillStyle = '#3a2410';
  g.lineWidth = H * 0.06;
  g.strokeRect(H * 0.08, H * 0.08, W - H * 0.16, H * 0.84);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = Math.round(H * 0.72);
  g.font = `700 ${size}px ${SANS}`;
  // La police de secours est plus large : resserrée pour rester dans la plaque.
  const { width } = g.measureText(tr('HALL OF FAME'));
  if (width > W * 0.86) size = Math.floor((size * W * 0.86) / width);
  g.font = `700 ${size}px ${SANS}`;
  g.fillText(tr('HALL OF FAME'), W / 2, H * 0.54);
}

export interface PosterContent {
  courseId: string;
  name: string;
  stats: string;
  /** Le relief du parcours, de 0 à 1 (`posterProfile`). */
  profile: readonly number[];
}

/** Les centres des flèches ‹ ›, en pixels du canevas de l'affiche (700 × 980) ; leurs boutons : `posterPrev`, `posterNext`. */
export const POSTER_PILLS = { prev: { x: 105, y: 325 }, next: { x: 595, y: 325 } } as const;

/** L'écran de l'ordinateur en miniature : une pastille par service, à gauche d'où ça vient, à droite où ça repart. */
export interface MiniScreen {
  from: { color: string; on: boolean }[];
  to: { color: string; on: boolean }[];
}

const ZONE: Record<string, string> = { z1: '#a7b4c2', z2: '#4c8fd6', z3: '#2fa36b', z4: '#e6b422', z5: '#f07c1f', z6: '#d6362f', free: '#c9ced6' };
const INK = '#1f3a6b';
const HAND = '"Segoe Print", "Bradley Hand", "Chalkboard SE", "Comic Sans MS", cursive';
const SANS = '"Barlow Condensed", "Arial Narrow", sans-serif';

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Le tableau : fond blanc un peu sali, titre et sous-titre au feutre, profil par zones ; `reveal` (0 à 1) trace de gauche à
 * droite. Les tailles suivent la largeur : la hauteur dépend de la place au mur.
 */
export function drawBoard(c: HTMLCanvasElement, page: BoardPage | null, reveal: number): void {
  const g = c.getContext('2d')!;
  const { width: W, height: H } = c;
  g.fillStyle = '#fbfbf7';
  g.fillRect(0, 0, W, H);
  // Traces d'anciens effacements.
  g.fillStyle = 'rgba(160, 170, 185, 0.08)';
  for (const [x, y, r] of [[0.2, 0.7, 0.12], [0.7, 0.3, 0.16], [0.85, 0.75, 0.1]] as const) {
    g.beginPath();
    g.ellipse(x * W, y * H, r * W, r * H * 0.6, 0.2, 0, Math.PI * 2);
    g.fill();
  }
  g.save();
  g.beginPath();
  g.rect(0, 0, W * Math.max(0, Math.min(1, reveal)), H);
  g.clip();
  const pad = W * 0.06;
  const room = W - 2 * pad;
  const write = (text: string, y: number, size: number, color: string) => {
    g.fillStyle = color;
    g.font = `600 ${Math.round(W * size)}px ${HAND}`;
    g.textBaseline = 'alphabetic';
    fitText(g, text, pad, y, room);
  };
  const content = page?.session;
  // Le tableau se lit de loin, sur un téléphone : grands caractères. « Aujourd’hui » pousse le reste vers le bas.
  const top = page?.kicker ? W * 0.12 : 0;
  if (page?.kicker) write(page.kicker, W * 0.135, 0.1, '#c2410c');
  const bottom = H - (page?.next ? W * 0.18 : W * 0.06);
  if (!content) {
    write(tr('Sortie libre'), top + W * 0.22, 0.145, INK);
    // Sur deux lignes, et resserrées au besoin : la police « feutre » change d'un système à l'autre.
    write(tr('pas de consigne,'), top + W * 0.39, 0.09, '#4a5a78');
    write(tr('la pente fait le reste'), top + W * 0.52, 0.09, '#4a5a78');
  } else {
    write(content.title, top + W * 0.16, 0.125, INK);
    write(content.sub, top + W * 0.27, 0.08, '#4a5a78');
    // Le profil, dans le bas du tableau, jamais plus haut que la moitié de sa largeur.
    const h = Math.min(bottom - top - W * 0.33, W * 0.55);
    const box = { x: pad, y: bottom - h, w: room, h };
    g.save();
    g.translate(box.x, box.y);
    g.scale(box.w / content.frame.w, box.h / content.frame.h);
    for (const s of content.shapes) {
      const p = new Path2D(s.d);
      g.fillStyle = ZONE[s.zone] ?? ZONE.free!;
      g.fill(p);
      g.lineWidth = (content.frame.w / box.w) * 2.2;
      g.strokeStyle = INK;
      g.stroke(p);
    }
    g.restore();
    if (content.ftpY !== undefined) {
      const y = box.y + (content.ftpY / content.frame.h) * box.h;
      g.setLineDash([W * 0.012, W * 0.01]);
      g.strokeStyle = '#c2410c';
      g.lineWidth = Math.max(2, W * 0.004);
      g.beginPath();
      g.moveTo(box.x, y);
      g.lineTo(box.x + box.w, y);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#c2410c';
      g.font = `600 ${Math.round(W * 0.05)}px ${HAND}`;
      g.textAlign = 'right';
      g.fillText('FTP', box.x + box.w, y - W * 0.01);
      g.textAlign = 'left';
    }
    g.strokeStyle = INK;
    g.lineWidth = Math.max(3, W * 0.005);
    g.beginPath();
    g.moveTo(box.x, box.y + box.h);
    g.lineTo(box.x + box.w, box.y + box.h);
    g.stroke();
  }
  if (page?.next) write(page.next, H - W * 0.06, 0.09, INK);
  g.restore();
}

/** Écrit `text`, resserré horizontalement s'il dépasse `maxW`. */
function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number) {
  const w = g.measureText(text).width;
  if (w <= maxW) return g.fillText(text, x, y);
  g.save();
  g.translate(x, y);
  g.scale(maxW / w, 1);
  g.fillText(text, 0, 0);
  g.restore();
}

/** Taille de départ du nom, et hauteur qui lui revient sous l'illustration, en pixels du canevas. */
const NAME_SIZE = 150;
const NAME_ROOM = 305;
const LINE = 0.9;

/** Le nom en trois lignes au plus, réduit autant qu'il faut : jamais coupé. */
export function posterNameLines(measure: (text: string, size: number) => number, name: string, maxW: number): { lines: string[]; size: number } {
  const words = name.split(' ');
  for (let size = NAME_SIZE; ; size -= 4) {
    const lines: string[] = [];
    for (const word of words) {
      const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && measure(longer, size) <= maxW) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    if (size <= 8 || (lines.length <= 3 && lines.length * size * LINE <= NAME_ROOM && lines.every((l) => measure(l, size) <= maxW))) return { lines, size };
  }
}

const CREAM = '#fff6e2';
/** Le cadre de l'illustration dans le canevas. */
const ART = { x: 30, y: 30, w: 640, h: 558 };

function polygon(g: CanvasRenderingContext2D, color: string, points: readonly (readonly [number, number])[]): void {
  g.fillStyle = color;
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
}

function disc(g: CanvasRenderingContext2D, color: string, x: number, y: number, r: number): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

/** Dehors : soleil ou lune, trois crêtes (la plus proche suit le relief), la route en lacets. */
function outdoorArt(g: CanvasRenderingContext2D, pal: PosterPalette, profile: readonly number[]): void {
  const { x, y, w, h } = ART;
  const base = y + h;
  const right = x + w;
  if (pal.theme === 'night') {
    for (let i = 0; i < 40; i++) disc(g, '#ffffff', x + ((i * 173) % w), y + ((i * 97) % 260), i % 5 ? 2 : 3.5);
    disc(g, '#f4f1ff', 500, 150, 60);
    disc(g, pal.sky[0], 528, 135, 52);
  } else disc(g, '#fff3d6', 500, 160, 76);
  polygon(g, pal.ridges[0], [[x, base], [x, 400], [150, 250], [270, 380], [410, 205], [560, 370], [right, 290], [right, base]]);
  polygon(g, pal.ridges[1], [[x, base], [x, 450], [190, 345], [330, 450], [480, 340], [right, 440], [right, base]]);
  const crest = profile.length > 1 ? profile : [0, 0];
  polygon(g, pal.ridges[2], [[x, base], ...crest.map((v, i) => [x + (w * i) / (crest.length - 1), 520 - v * 150] as const), [right, base]]);
  // La route : un ruban en lacets, large au premier plan.
  g.strokeStyle = pal.theme === 'night' ? '#fde68a' : CREAM;
  g.lineJoin = g.lineCap = 'round';
  const bends = [[330, base + 20], [455, 545], [265, 505], [390, 465], [320, 440], [352, 418]] as const;
  bends.slice(1).forEach(([bx, by], i) => {
    const [ax, ay] = bends[i]!;
    g.lineWidth = 46 - i * 9;
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.stroke();
  });
}

/** En salle : les projecteurs et la piste ovale. */
function indoorArt(g: CanvasRenderingContext2D, pal: PosterPalette): void {
  for (const px of [140, 350, 560]) {
    polygon(g, 'rgba(255, 244, 214, 0.16)', [[px - 16, ART.y], [px + 16, ART.y], [px + 110, 420], [px - 110, 420]]);
    disc(g, '#fff3d6', px, ART.y + 22, 18);
  }
  const ring = (color: string, rx: number, ry: number) => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(350, 450, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  };
  ring(pal.ridges[0], 330, 175);
  ring(CREAM, 262, 128);
  ring(pal.ridges[1], 250, 119);
  ring(CREAM, 205, 90);
  ring(pal.ridges[2], 196, 83);
}

/** L'affiche de course : l'illustration en aplats et ses flèches, le nom en très grand, la distance et le dénivelé. */
export async function drawPoster(c: HTMLCanvasElement, p: PosterContent): Promise<void> {
  await globalThis.document?.fonts?.load(`700 ${NAME_SIZE}px "Barlow Condensed"`).catch(() => undefined);
  const g = c.getContext('2d')!;
  const { width: W, height: H } = c;
  const pal = posterPalette(p.courseId);
  g.fillStyle = CREAM;
  g.fillRect(0, 0, W, H);
  g.save();
  g.beginPath();
  g.rect(ART.x, ART.y, ART.w, ART.h);
  g.clip();
  const sky = g.createLinearGradient(0, ART.y, 0, ART.y + ART.h);
  pal.sky.forEach((color, i) => sky.addColorStop(i / 2, color));
  g.fillStyle = sky;
  g.fillRect(ART.x, ART.y, ART.w, ART.h);
  if (pal.theme === 'indoor') indoorArt(g, pal);
  else outdoorArt(g, pal, p.profile);
  g.restore();

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [pill, way] of [[POSTER_PILLS.prev, -1], [POSTER_PILLS.next, 1]] as const) {
    disc(g, CREAM, pill.x, pill.y, 48);
    g.strokeStyle = '#14263d';
    g.lineWidth = 11;
    g.lineJoin = g.lineCap = 'round';
    g.beginPath();
    g.moveTo(pill.x - way * 9, pill.y - 18);
    g.lineTo(pill.x + way * 10, pill.y);
    g.lineTo(pill.x - way * 9, pill.y + 18);
    g.stroke();
  }

  const font = (size: number) => `700 ${size}px ${SANS}`;
  const measure = (text: string, size: number) => {
    g.font = font(size);
    return g.measureText(text.toUpperCase()).width;
  };
  const { lines, size } = posterNameLines(measure, p.name, W - 80);
  g.fillStyle = '#14263d';
  g.font = font(size);
  const top = ART.y + ART.h + 14 + (NAME_ROOM - lines.length * size * LINE) / 2;
  lines.forEach((line, i) => g.fillText(line.toUpperCase(), W / 2, top + (i + 0.5) * size * LINE));
  g.fillStyle = '#c2410c';
  g.font = font(54);
  fitText(g, p.stats.toUpperCase(), W / 2, H - 40, W - 80);
  g.textAlign = 'left';
}

/** Le trajet vu de loin (ui/home/garage-journey-view.ts) : des pastilles, un trait vert pour ce qui est relié. Aucun texte. */
export function drawScreen(c: HTMLCanvasElement, screen: MiniScreen): void {
  const g = c.getContext('2d')!;
  const { width: W, height: H } = c;
  const box = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  };
  const disc = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  box(0, 0, W, H, 0, '#fbf7f0');
  box(0, 0, W, H * 0.13, 0, '#ffffff');
  box(W * 0.05, H * 0.045, W * 0.34, H * 0.045, H * 0.02, '#1e2430');

  const rowH = H * 0.195;
  const pillW = W * 0.29;
  const cx = W / 2;
  const cy = H * 0.57;
  const hub = H * 0.13;
  for (const [services, x, edge, end] of [
    [screen.from, W * 0.05, W * 0.05 + pillW, cx - hub],
    [screen.to, W * 0.95 - pillW, W * 0.95 - pillW, cx + hub],
  ] as const) {
    services.forEach((service, i) => {
      const y = H * 0.18 + i * rowH;
      const mid = y + rowH * 0.42;
      if (service.on) {
        const bend = (edge + end) / 2;
        g.strokeStyle = '#1f8a43';
        g.lineWidth = H * 0.018;
        g.beginPath();
        g.moveTo(edge, mid);
        g.bezierCurveTo(bend, mid, bend, cy, end, cy);
        g.stroke();
        box(x - 3, y - 3, pillW + 6, rowH * 0.84 + 6, H * 0.045, '#1f8a43');
      }
      box(x, y, pillW, rowH * 0.84, H * 0.04, service.on ? '#ffffff' : '#f0e8da');
      g.globalAlpha = service.on ? 1 : 0.4;
      disc(x + rowH * 0.45, mid, rowH * 0.24, service.color);
      box(x + rowH * 0.85, mid - H * 0.016, pillW * 0.45, H * 0.032, H * 0.016, '#1e2430');
      g.globalAlpha = 1;
    });
  }
  // La roue au milieu.
  disc(cx, cy, hub, '#ffffff');
  g.strokeStyle = '#c2410c';
  g.lineWidth = H * 0.028;
  g.beginPath();
  g.arc(cx, cy, hub * 0.55, 0, Math.PI * 2);
  g.stroke();
  disc(cx, cy, hub * 0.14, '#14171a');
}
