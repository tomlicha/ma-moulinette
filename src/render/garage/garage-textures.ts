/**
 * Ce qui est dessiné sur les objets du garage (docs/design/accueil-garage.md) : le tableau blanc (la séance au feutre),
 * l'affiche du parcours et l'écran de l'ordinateur. Chacun est un canevas 2D qui devient la texture d'un plan de la vue.
 * Le contenu arrive déjà calculé (textes, formes du profil) : rien ici ne connaît une séance ou un parcours.
 */

/** La séance au tableau : le profil vient de `profileShapes` (chemins SVG dans un cadre `w` × `h`). */
export interface BoardContent {
  title: string;
  sub: string;
  shapes: { d: string; zone: string }[];
  frame: { w: number; h: number };
  /** Hauteur de la ligne de FTP dans ce cadre (0 en haut), si elle existe. */
  ftpY?: number;
}

export interface PosterContent {
  kicker: string;
  name: string;
  stats: string;
  /** Le paysage du parcours : contenu d'un `<svg viewBox="0 0 800 420">`. */
  sceneSvg: string;
  /** Le profil du parcours : un `<svg>` complet. */
  sparkSvg?: string;
}

/** Une ligne de l'écran de l'ordinateur : un service et s'il est relié. */
export interface ScreenLine {
  name: string;
  color: string;
  on: boolean;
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

/** Le tableau : fond blanc un peu sali, titre et sous-titre au feutre, profil par zones ; `reveal` (0 à 1) trace de gauche à droite. */
export function drawBoard(c: HTMLCanvasElement, content: BoardContent | null, reveal: number): void {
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
  if (!content) {
    g.fillStyle = INK;
    g.font = `600 ${Math.round(H * 0.2)}px ${HAND}`;
    g.textBaseline = 'middle';
    fitText(g, 'Sortie libre', pad, H * 0.4, W - 2 * pad);
    g.font = `600 ${Math.round(H * 0.09)}px ${HAND}`;
    g.fillStyle = '#4a5a78';
    // Sur deux lignes, et resserrées au besoin : la police « feutre » change d'un système à l'autre.
    fitText(g, 'pas de consigne,', pad, H * 0.62, W - 2 * pad);
    fitText(g, 'la pente fait le reste', pad, H * 0.75, W - 2 * pad);
  } else {
    g.fillStyle = INK;
    g.textBaseline = 'alphabetic';
    g.font = `600 ${Math.round(H * 0.13)}px ${HAND}`;
    fitText(g, content.title, pad, H * 0.2, W - 2 * pad);
    g.font = `600 ${Math.round(H * 0.08)}px ${HAND}`;
    g.fillStyle = '#4a5a78';
    fitText(g, content.sub, pad, H * 0.33, W - 2 * pad);
    // Le profil, dans le bas du tableau.
    const box = { x: pad, y: H * 0.42, w: W - 2 * pad, h: H * 0.48 };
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
      g.lineWidth = Math.max(2, H * 0.006);
      g.beginPath();
      g.moveTo(box.x, y);
      g.lineTo(box.x + box.w, y);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#c2410c';
      g.font = `600 ${Math.round(H * 0.055)}px ${HAND}`;
      g.textAlign = 'right';
      g.fillText('FTP', box.x + box.w, y - H * 0.015);
      g.textAlign = 'left';
    }
    g.strokeStyle = INK;
    g.lineWidth = Math.max(3, H * 0.008);
    g.beginPath();
    g.moveTo(box.x, box.y + box.h);
    g.lineTo(box.x + box.w, box.y + box.h);
    g.stroke();
  }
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

/** Charge un SVG comme image (pour le peindre dans un canevas). */
export function svgImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error('affiche : dessin illisible'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

/** L'affiche : le paysage en haut, puis « PARCOURS », le nom, les chiffres et le profil. */
export async function drawPoster(c: HTMLCanvasElement, p: PosterContent): Promise<void> {
  const g = c.getContext('2d')!;
  const { width: W, height: H } = c;
  const [scene, spark] = await Promise.all([
    svgImage(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 420" preserveAspectRatio="xMidYMid slice" width="800" height="420">${p.sceneSvg}</svg>`).catch(() => null),
    p.sparkSvg ? svgImage(p.sparkSvg.includes('xmlns') ? p.sparkSvg : p.sparkSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')).catch(() => null) : Promise.resolve(null),
  ]);
  g.fillStyle = '#fffdf8';
  g.fillRect(0, 0, W, H);
  const m = W * 0.06;
  const artH = H * 0.6;
  if (scene) {
    // Le paysage remplit son cadre (recadré au centre).
    const k = Math.max((W - 2 * m) / 800, artH / 420);
    const sw = (W - 2 * m) / k;
    const sh = artH / k;
    g.drawImage(scene, (800 - sw) / 2, (420 - sh) / 2, sw, sh, m, m, W - 2 * m, artH);
  } else {
    g.fillStyle = '#e9dcc4';
    g.fillRect(m, m, W - 2 * m, artH);
  }
  let y = m + artH + H * 0.055;
  g.fillStyle = '#8a7a5c';
  g.font = `700 ${Math.round(H * 0.032)}px ${SANS}`;
  g.fillText(p.kicker.toUpperCase(), m, y);
  y += H * 0.075;
  g.fillStyle = '#1e2430';
  g.font = `700 ${Math.round(H * 0.07)}px ${SANS}`;
  fitText(g, p.name, m, y, W - 2 * m);
  y += H * 0.055;
  g.fillStyle = '#4a4f5c';
  g.font = `600 ${Math.round(H * 0.038)}px ${SANS}`;
  fitText(g, p.stats, m, y, W - 2 * m);
  if (spark) g.drawImage(spark, m, y + H * 0.02, W - 2 * m, H - y - H * 0.02 - m * 0.6);
}

/** L'écran de l'ordinateur : une ligne par service, une coche verte quand il est relié. */
export function drawScreen(c: HTMLCanvasElement, title: string, lines: ScreenLine[]): void {
  const g = c.getContext('2d')!;
  const { width: W, height: H } = c;
  g.fillStyle = '#f7f3ec';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#1e2430';
  g.font = `700 ${Math.round(H * 0.11)}px ${SANS}`;
  g.textBaseline = 'middle';
  fitText(g, title, W * 0.06, H * 0.12, W * 0.88);
  const rowH = (H * 0.8) / Math.max(4, lines.length);
  lines.forEach((l, i) => {
    const y = H * 0.27 + rowH * (i + 0.5);
    g.fillStyle = l.color;
    g.beginPath();
    g.arc(W * 0.09, y, rowH * 0.22, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = l.on ? '#1e2430' : '#8a8f99';
    g.font = `600 ${Math.round(rowH * 0.5)}px ${SANS}`;
    fitText(g, l.name, W * 0.17, y, W * 0.6);
    if (l.on) {
      g.strokeStyle = '#2f7a3e';
      g.lineWidth = rowH * 0.12;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(W * 0.83, y);
      g.lineTo(W * 0.86, y + rowH * 0.18);
      g.lineTo(W * 0.92, y - rowH * 0.2);
      g.stroke();
    }
  });
}
