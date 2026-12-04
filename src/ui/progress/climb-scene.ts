import type { Stage } from '../../domain/progress/climb';
import type { Paints } from '../../domain/progress/wardrobe/pieces';
import { shade } from './climb-color';
import type { ClimbLayout, Marker, Point } from './climb-layout';
import { riderSvg } from './climb-rider';

/**
 * Le paysage de la montée, dessiné à plat à la taille de l'écran : le ciel, trois plans de montagnes, la route qui
 * s'éloigne et sa part déjà faite, les bornes, le coureur. Purement décoratif : ce qu'il dit est aussi écrit par-dessus.
 * Dessin issu de nos seuls nombres.
 */

interface Palette {
  sky: [string, string];
  sun: string;
  far: string;
  mid: string;
  ground: string;
  road: string;
  snow: boolean;
  /** Pas d'arbres au-dessus des nuages. */
  tree: string | undefined;
  night: boolean;
}

export const PALETTE: Record<Stage, Palette> = {
  plain: { sky: ['#9fd6f2', '#fdf3da'], sun: '#ffe45c', far: '#a8cbb4', mid: '#b9d67f', ground: '#8fc258', road: '#6f6459', snow: false, tree: '#3f8f4a', night: false },
  cols: { sky: ['#ffb868', '#fff1d4'], sun: '#fff3b0', far: '#e2ad86', mid: '#cf8f52', ground: '#a9683a', road: '#5a483b', snow: true, tree: '#3d6b45', night: false },
  clouds: { sky: ['#0f1638', '#5b4a8f'], sun: '#fff6e0', far: '#3d4179', mid: '#6a67a8', ground: '#e6e0f2', road: '#2a2352', snow: true, tree: undefined, night: true },
};

/** Les sommets de chaque étape, en parts de l'écran. */
const PEAKS: Record<Stage, [number, number][]> = {
  plain: [[0.12, 0.78], [0.38, 0.66], [0.66, 0.72], [0.9, 0.58]],
  cols: [[0.1, 0.62], [0.36, 0.42], [0.62, 0.5], [0.86, 0.27]],
  clouds: [[0.14, 0.6], [0.34, 0.5], [0.64, 0.44], [0.88, 0.24]],
};

const INK = '#14171a';

/** Un hasard qui retombe toujours pareil : le paysage ne change pas d'une ouverture à l'autre. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const list = (pts: readonly [number, number][]) => pts.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).join(' ');
const poly = (pts: readonly [number, number][], fill: string, extra = '') => `<polygon points="${list(pts)}" fill="${fill}"${extra}/>`;

function range(W: number, H: number, base: number, peaks: readonly [number, number][], colour: string, spread: number, snow: boolean, night: boolean): string {
  const outline: [number, number][] = [[0, base + H * 0.03]];
  let faces = '';
  for (const [fx, fy] of peaks) {
    const px = fx * W;
    const py = fy * H;
    const w = W * spread;
    const left2: [number, number] = [px - w * 0.62, (py + base) / 2 + H * 0.01];
    const left: [number, number] = [px - w * 0.28, py + (base - py) * 0.28];
    const right: [number, number] = [px + w * 0.2, py + (base - py) * 0.22];
    const right2: [number, number] = [px + w * 0.52, (py + base) / 2 + H * 0.035];
    const foot: [number, number] = [px + w * 0.9, base + H * 0.012];
    outline.push([px - w, base], left2, left, [px, py], right, right2, foot);
    faces += poly([[px, py], right, right2, foot, [px + w * 0.2, base + H * 0.07], [px + w * 0.06, (py + base) / 2]], shade(colour, -0.16));
    faces += poly([[px, py], [px + w * 0.06, (py + base) / 2], [px + w * 0.2, base + H * 0.07], [px - w * 0.16, base + H * 0.02], [px - w * 0.04, (py + base) / 2 - H * 0.02]], shade(colour, -0.05));
    faces += poly([[px, py], left, left2, [px - w * 0.4, (py + base) / 2 + H * 0.05]], shade(colour, 0.17));
    if (snow) {
      const d = (base - py) * 0.26;
      faces += poly([[px, py], [px - w * 0.2, py + d * 0.8], [px - w * 0.1, py + d * 0.68], [px - w * 0.05, py + d * 1.15], [px + w * 0.02, py + d * 0.8]], night ? '#e6e1fa' : '#fffaf0');
      faces += poly([[px, py], [px + w * 0.02, py + d * 0.8], [px + w * 0.07, py + d * 1.25], [px + w * 0.11, py + d * 0.72], [px + w * 0.17, py + d * 0.88]], night ? '#aaa3d6' : '#e4d3c4');
    }
  }
  outline.push([W, base], [W, H], [0, H]);
  return poly(outline, colour) + faces;
}

function cloud(cx: number, cy: number, w: number, opacity: number, night: boolean): string {
  const h = w * 0.22;
  const colour = night ? '#8d88c4' : '#fffaf0';
  const top: [number, number][] = [[cx - w / 2, cy], [cx - w * 0.32, cy - h * 0.7], [cx - w * 0.14, cy - h * 0.5], [cx + w * 0.04, cy - h], [cx + w * 0.24, cy - h * 0.55], [cx + w * 0.36, cy - h * 0.62], [cx + w / 2, cy]];
  const under: [number, number][] = [[cx + w * 0.34, cy + h * 0.28], [cx - w * 0.34, cy + h * 0.28]];
  return `<g opacity="${opacity}">${poly([...top, ...under], colour)}${poly([[cx - w / 2, cy], [cx + w / 2, cy], ...under], shade(colour, -0.08))}</g>`;
}

function tree(x: number, y: number, s: number, colour: string): string {
  let out = `<rect x="${(x - s * 0.08).toFixed(1)}" y="${Math.round(y - s * 0.1)}" width="${(s * 0.16).toFixed(1)}" height="${Math.round(s * 0.42)}" fill="#5a3c1e"/>`;
  for (const [dy, w] of [[0, 0.62], [-0.55, 0.5], [-1.05, 0.36]] as const) {
    const foot = y + dy * s;
    const tip: [number, number] = [x, foot - s * 0.9];
    out += poly([tip, [x + w * s, foot], [x, foot + s * 0.14], [x - w * s, foot]], shade(colour, 0.08)) + poly([tip, [x + w * s, foot], [x, foot + s * 0.14]], shade(colour, -0.2));
  }
  return out;
}

const MARKER_CAP: Record<Marker['kind'], string> = { done: '#ffc21a', next: '#ff8a00', between: '#e8dcc4', summit: '#d6362f' };

/** Une borne de col : corps clair, calotte de couleur, posée sur le bord de la route. */
function markerSvg(m: Marker): string {
  const glow = m.kind === 'next' || m.kind === 'summit' ? ' class="cb-glow"' : '';
  return `<svg${glow} x="${Math.round(m.x - m.w / 2)}" y="${m.y - m.h}" width="${m.w}" height="${m.h}" viewBox="0 0 40 52" overflow="visible" data-marker="${m.kind}">
<path d="M3 51 L3 20 Q3 2 20 2 Q37 2 37 20 L37 51 Z" fill="#fffaf0" stroke="${INK}" stroke-width="3"/><path d="M3 21 Q3 2 20 2 Q37 2 37 21 Z" fill="${MARKER_CAP[m.kind]}" stroke="${INK}" stroke-width="3"/>
<text x="20" y="42" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" font-size="20" fill="${INK}">${Math.trunc(m.level)}</text></svg>`;
}

export function climbScene(layout: ClimbLayout, stage: Stage, paints: Paints): string {
  const { width: W, height: H, compact, road, widths } = layout;
  const p = PALETTE[stage];
  const random = seeded(7919 + W);
  const between = (from: number, to: number) => from + random() * (to - from);
  const sx = W * 0.56;
  const o: string[] = [
    `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false"><defs>
<linearGradient id="cb-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset=".7" stop-color="${p.sky[1]}"/></linearGradient>
<linearGradient id="cb-haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[1]}" stop-opacity="0"/><stop offset="1" stop-color="${p.sky[1]}" stop-opacity="${p.night ? 0.5 : 0.8}"/></linearGradient>
<linearGradient id="cb-shadow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
<radialGradient id="cb-halo"><stop offset="0" stop-color="${p.sun}" stop-opacity=".95"/><stop offset="1" stop-color="${p.sun}" stop-opacity="0"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="url(#cb-sky)"/>
<circle cx="${sx}" cy="${H * 0.36}" r="${H * (p.night ? 0.2 : 0.34)}" fill="url(#cb-halo)" opacity="${p.night ? 0.35 : 1}"/>`,
  ];
  if (p.night) {
    for (let i = 0; i < (compact ? 40 : 90); i++) {
      o.push(`<circle cx="${Math.round(between(0, W))}" cy="${Math.round(between(0, H * 0.55))}" r="${between(0.7, 1.9).toFixed(1)}" fill="#fff" opacity="${between(0.3, 0.95).toFixed(2)}"/>`);
    }
    // Un croissant : le bord du disque, puis un arc plus ouvert qui revient.
    const r = H * 0.062;
    const moon = H * 0.22;
    o.push(`<path d="M${sx} ${moon - r} A${r} ${r} 0 1 0 ${sx + r} ${moon} A${r * 0.8} ${r * 0.8} 0 0 1 ${sx} ${moon - r} Z" fill="#fff6e0"/>`);
  } else {
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI) / 7;
      const r = W * 0.8;
      o.push(poly([[sx, H * 0.36], [sx + r * Math.cos(a), H * 0.36 + r * Math.sin(a)], [sx + r * Math.cos(a + 0.12), H * 0.36 + r * Math.sin(a + 0.12)]], '#fff', ' opacity=".09"'));
    }
    o.push(`<circle cx="${sx}" cy="${H * 0.36}" r="${H * 0.075}" fill="${p.sun}"/>`);
  }
  for (const [x, y, w, opacity] of [[0.4, 0.17, 0.12, 0.85], [0.74, 0.4, 0.09, 0.7], [0.97, 0.14, 0.13, 0.6], [0.33, 0.46, 0.07, 0.5]] as const) {
    o.push(cloud(x * W, y * H, w * W, opacity, p.night));
  }

  const peaks = PEAKS[stage];
  const spread = stage === 'plain' ? 0.22 : 0.17;
  const [p0, p1, p2, p3] = peaks.map(([, y]) => y) as [number, number, number, number];
  o.push(range(W, H, H * 0.66, [[0.26, p1 + 0.07], [0.5, p2], [0.76, p1 + 0.1], [0.99, p0 - 0.14]], shade(p.far, p.night ? -0.1 : 0.28), spread * 0.85, false, p.night));
  o.push(`<rect y="${H * 0.46}" width="${W}" height="${H * 0.24}" fill="url(#cb-haze)"/>`);
  o.push(range(W, H, H * 0.72, peaks, p.far, spread, p.snow, p.night));
  o.push(`<rect y="${H * 0.58}" width="${W}" height="${H * 0.16}" fill="url(#cb-haze)" opacity=".75"/>`);
  o.push(range(W, H, H * 0.82, [[0, p0 + 0.11], [0.27, p1 + 0.27], [0.55, p2 + 0.18], [0.77, p3 + 0.33], [1, p3 + 0.18]], p.mid, 0.2, false, p.night));

  const roadY = (x: number) => {
    for (let i = 0; i + 1 < road.length; i++) {
      const a = road[i]!;
      const b = road[i + 1]!;
      if (x >= a.x && x <= b.x) return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    }
    return road.at(-1)!.y;
  };
  if (p.tree) for (const fx of [0.31, 0.345, 0.53, 0.56, 0.59, 0.74, 0.765, 0.955]) o.push(tree(fx * W, roadY(fx * W) - H * 0.012, H * between(0.022, 0.034), p.tree));

  const pts = road.map((q): [number, number] => [q.x, q.y]);
  o.push(poly([...pts, [W + 20, H], [-20, H]], p.ground));
  for (let i = 0; i + 1 < road.length; i++) {
    const a = road[i]!;
    const b = road[i + 1]!;
    const foot: [number, number] = [(a.x + b.x) / 2 + W * 0.045, H];
    o.push(poly([[a.x, a.y], [b.x, b.y], foot], shade(p.ground, i % 2 ? -0.1 : 0.08)));
    o.push(poly([[a.x, a.y], foot, [a.x - W * 0.02, H]], shade(p.ground, -0.03)));
  }
  if (p.night) {
    for (let i = 0; i < 16; i++) {
      const x = between(0, W);
      const y = roadY(x) + between(H * 0.1, H * 0.24);
      const r = between(H * 0.04, H * 0.09);
      // Des bancs de nuages bas et larges.
      o.push(poly([[x - r * 2, y + r * 0.3], [x - r * 1.2, y - r * 0.15], [x - r * 0.5, y - r * 0.1], [x, y - r * 0.42], [x + r * 0.8, y - r * 0.18], [x + r * 1.3, y - r * 0.24], [x + r * 2, y + r * 0.3]], '#f7f3ff'));
      o.push(poly([[x - r * 2, y + r * 0.3], [x + r * 2, y + r * 0.3], [x + r * 1.4, y + r * 0.52], [x - r * 1.4, y + r * 0.52]], '#cbc1e8'));
    }
  }
  o.push(`<rect y="${H * 0.7}" width="${W}" height="${H * 0.3}" fill="url(#cb-shadow)"/>`);

  /** Une bande le long de la route, entre deux fractions de sa largeur. */
  const band = (line: readonly (Point & { w: number })[], from: number, to: number, fill: string, extra = '') =>
    poly([...line.map((q): [number, number] => [q.x, q.y + q.w * from]), ...line.map((q): [number, number] => [q.x, q.y + q.w * to]).reverse()], fill, extra);
  const full = road.map((q, i) => ({ ...q, w: widths[i]! }));
  o.push(band(full, 0.5, 1, '#000', ' opacity=".22"'));
  if (p.night) ['#ff6b5a', '#ffc93c', '#4cc35a', '#2f9bff', '#9b7bff'].forEach((c, i) => o.push(band(full, -0.5 + i / 5, -0.3 + i / 5 + 0.02, c)));
  else o.push(band(full, -0.5, 0.5, p.road));
  const line = (offset: number, opacity: number, width: number, dash = '') =>
    `<polyline points="${list(full.map((q): [number, number] => [q.x, q.y + q.w * offset]))}" fill="none" stroke="#fff6e0" stroke-opacity="${opacity}" stroke-width="${width}"${dash}/>`;
  o.push(line(-0.5, 0.9, compact ? 1.5 : 2.5), line(0.5, 0.6, compact ? 1.2 : 2), line(0, 0.6, compact ? 1.5 : 2.5, ` stroke-dasharray="${compact ? '8 12' : '16 20'}"`));

  // La part déjà faite du niveau : une traînée dorée jusqu'à la roue du coureur.
  const a = road[1]!;
  const b = road[2]!;
  const t = (layout.rider.x - a.x) / (b.x - a.x);
  const wheel = { x: layout.rider.x, y: a.y + (b.y - a.y) * t, w: widths[1]! + (widths[2]! - widths[1]!) * t };
  const done = [full[0]!, full[1]!, wheel];
  o.push(band(done, -0.52, 0.52, '#ffb800', ' opacity=".35" stroke="#ffd84a" stroke-width="10" stroke-linejoin="round"'), band(done, -0.4, 0.4, '#ffc21a'), band(done, -0.4, -0.08, '#ffe45c'));

  if (p.tree) {
    for (const [fx, dy, s] of [[0.018, 0.14, 0.07], [0.052, 0.17, 0.05], [0.47, 0.17, 0.06], [0.5, 0.2, 0.042], [0.72, 0.2, 0.052], [0.9, 0.2, 0.075], [0.935, 0.25, 0.055], [0.975, 0.19, 0.06]] as const) {
      o.push(tree(fx * W, roadY(fx * W) + H * dy, H * s * 0.8, p.tree));
    }
  }
  for (const [fx, dy] of [[0.12, 0.12], [0.29, 0.2], [0.63, 0.16], [0.82, 0.24]] as const) {
    const x = fx * W;
    const y = roadY(x) + H * dy;
    const r = H * 0.022;
    const rock = p.night ? '#b9aecf' : shade(p.ground, 0.25);
    o.push(poly([[x - r * 1.4, y + r], [x - r * 0.5, y - r * 0.6], [x + r * 0.5, y - r * 0.9], [x + r * 1.5, y + r]], rock));
    o.push(poly([[x + r * 0.5, y - r * 0.9], [x + r * 1.5, y + r], [x + r * 0.2, y + r]], shade(rock, -0.2)));
  }

  // Les deux poteaux du panneau du sommet, puis les bornes et le coureur.
  const top = layout.markers.at(-1)!;
  const sign = layout.summit;
  for (const dx of [0.14, 0.83]) {
    const y = sign.y + sign.h - 2;
    o.push(`<rect x="${Math.round(sign.x + sign.w * dx)}" y="${y}" width="${compact ? 3 : 5}" height="${Math.max(0, Math.round(top.y - y - 6))}" fill="${INK}"/>`);
  }
  o.push(...layout.markers.map(markerSvg), riderSvg(paints, layout.rider), '</svg>');
  return o.join('');
}
