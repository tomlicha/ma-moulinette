import type { Climb } from '../../domain/progress/climb';

/**
 * La place de chaque chose sur la montée, en pixels (docs/design/progression.md) : la route, le coureur, les bornes, la
 * carte du prochain niveau, le panneau du sommet, la montgolfière. Deux tailles : large, et compacte (téléphone couché,
 * petite fenêtre). Pur : l'écran donne ses dimensions et ses marges de sécurité.
 */

export interface Size {
  width: number;
  height: number;
  /** Marges que l'appareil réserve (encoche, barre d'accueil). */
  insets?: { top: number; right: number; bottom: number; left: number };
}

export interface Point {
  x: number;
  y: number;
}

export interface Box extends Point {
  w: number;
  h: number;
}

export interface Marker extends Point {
  level: number;
  w: number;
  h: number;
  kind: 'done' | 'next' | 'between' | 'summit';
}

export interface ClimbLayout {
  width: number;
  height: number;
  compact: boolean;
  road: Point[];
  /** Largeur de la route en chaque point : elle s'éloigne. */
  widths: number[];
  rider: Point & { angle: number; scale: number };
  /** Posées sur le bord haut de la route : `y` est leur pied. */
  markers: Marker[];
  /** Positions dans la zone sûre, à partir du coin de l'écran. */
  level: Box;
  next: Box;
  summit: Box;
  balloon: Box;
  dock: Box;
  nav: { top: number; height: number };
}

const WIDE = {
  nav: { top: 24, height: 48 },
  level: { x: 44, y: 98, w: 410, h: 256 },
  next: { w: 300, h: 146, gap: 16 },
  summit: { w: 200, h: 106, gap: 20 },
  balloon: { w: 64, h: 90 },
  dock: { side: 32, bottom: 22, h: 98 },
  road: { from: 50, to: 15 },
  marker: { done: [36, 47], next: [44, 57], between: [31, 40], summit: [38, 49] },
  rider: 1.08,
} as const;

const COMPACT = {
  nav: { top: 10, height: 44 },
  level: { x: 20, y: 60, w: 230, h: 122 },
  next: { w: 196, h: 82, gap: 6 },
  summit: { w: 126, h: 62, gap: 8 },
  balloon: { w: 35, h: 49 },
  dock: { side: 12, bottom: 8, h: 50 },
  road: { from: 28, to: 9 },
  marker: { done: [22, 29], next: [27, 35], between: [19, 25], summit: [23, 30] },
  rider: 0.6,
} as const;

/** En dessous, les éléments de la grande mise en page se toucheraient. */
export const isCompact = (width: number, height: number) => width < 1000 || height < 760;

/** Le coureur ne va ni sur la borne passée ni sous la carte : la part du niveau est ramenée entre ces deux fractions. */
const RIDER_FROM = 0.24;
const RIDER_SPAN = 0.38;

export function climbLayout(size: Size, climb: Climb): ClimbLayout {
  const { width, height } = size;
  const inset = size.insets ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const safeW = width - inset.left - inset.right;
  const safeH = height - inset.top - inset.bottom;
  const compact = isCompact(safeW, safeH);
  const k = compact ? COMPACT : WIDE;
  const x = (v: number) => Math.round(inset.left + v);
  const y = (v: number) => Math.round(inset.top + v);

  const level = { x: x(k.level.x), y: y(k.level.y), w: k.level.w, h: k.level.h };
  const bx = Math.max(safeW * (compact ? 0.498 : 0.5125), k.level.x + k.level.w + k.next.w / 2 + 8);
  const topX = Math.min(safeW * (compact ? 0.9 : 0.89), safeW - k.summit.w / 2 - 10);
  const a = { x: x(safeW * (compact ? 0.1 : 0.148)), y: y(safeH - (compact ? 84 : 200)) };
  const b = { x: x(bx), y: y(compact ? safeH * 0.636 : safeH - 322) };
  const top = { x: x(topX), y: y(compact ? safeH * 0.42 : safeH - 490) };

  const between = climb.between.map((lv, i) => {
    const f = (i + 1) / (climb.between.length + 1);
    const wave = (i % 2 === 0 ? 9 : -6) * (compact ? 0.5 : 1);
    return { level: lv, x: Math.round(b.x + (top.x - b.x) * f), y: Math.round(b.y + (top.y - b.y) * f + wave) };
  });
  const road = [
    { x: -20, y: a.y + (compact ? 10 : 22) },
    a,
    b,
    ...between.map((p) => ({ x: p.x, y: p.y })),
    top,
    { x: width + 20, y: top.y - (compact ? 7 : 18) },
  ];
  const span = road.at(-1)!.x - road[0]!.x;
  const widths = road.map((p) => k.road.from + (k.road.to - k.road.from) * Math.min(1, Math.max(0, (p.x - road[0]!.x) / span)));
  /** Le bord haut de la route sous le point `i`. */
  const edge = (i: number) => Math.round(road[i]!.y - widths[i]! / 2);

  const marker = (i: number, lv: number, kind: Marker['kind']): Marker => {
    const [w, h] = k.marker[kind];
    return { level: lv, kind, x: road[i]!.x, y: edge(i) + 3, w, h };
  };
  const summitAt = road.length - 2;
  const markers = [marker(1, climb.level, 'done'), ...between.map((p, i) => marker(3 + i, p.level, 'between')), marker(2, climb.next, 'next'), marker(summitAt, climb.summit, 'summit')];

  const t = RIDER_FROM + RIDER_SPAN * climb.share;
  const along = widths[1]! + (widths[2]! - widths[1]!) * t;
  const rider = {
    x: Math.round(a.x + (b.x - a.x) * t),
    y: Math.round(a.y + (b.y - a.y) * t - along * 0.08),
    angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    scale: k.rider,
  };

  const next = { x: Math.round(b.x - k.next.w / 2), y: edge(2) - k.marker.next[1] - k.next.gap - k.next.h, w: k.next.w, h: k.next.h };
  const summit = { x: Math.round(top.x - k.summit.w / 2), y: edge(summitAt) - k.marker.summit[1] - k.summit.gap - k.summit.h, w: k.summit.w, h: k.summit.h };

  // La montgolfière flotte entre la carte et le panneau ; faute de place, au-dessus de la carte.
  const gap = summit.x - (next.x + next.w);
  const fits = gap >= k.balloon.w + 8;
  const centre = fits ? next.x + next.w + gap / 2 : next.x + next.w / 2;
  const middle = fits ? y(compact ? 96 : safeH * 0.215) : next.y - k.balloon.h / 2 - 8;
  const balloon = {
    x: Math.round(centre - k.balloon.w / 2),
    y: Math.round(Math.max(middle - k.balloon.h / 2, y(k.nav.top + k.nav.height + 4))),
    w: k.balloon.w,
    h: k.balloon.h,
  };

  const dock = { x: x(k.dock.side), y: y(safeH - k.dock.bottom - k.dock.h), w: safeW - 2 * k.dock.side, h: k.dock.h };

  return { width, height, compact, road, widths, rider, markers, level, next, summit, balloon, dock, nav: { top: y(k.nav.top), height: k.nav.height } };
}
