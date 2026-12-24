import { velodromeIcon } from '../../../domain/course/network-map';
import { MAP_SPOTS, type MapFrame } from '../../../domain/course/world-map';
import type { Routes } from './draw-decor';
import { closest, n, pathOf } from './svg';

/** La couleur du parcours mis en avant. */
const ON = '#F76707';
const RAINBOW = ['#FF4D6D', '#FF922B', '#FFD43B', '#51CF66', '#339AF0', '#9775FA'];

const FLAG =
  '<path d="M0 0 V-30" stroke="#14171A" stroke-width="3" stroke-linecap="round"/><rect y="-31" width="20" height="14" fill="#fff" stroke="#14171A" stroke-width="1.5"/>' +
  '<path d="M0 -31h5v4.6h-5zM10 -31h5v4.6h-5zM5 -26.4h5v4.6h-5zM15 -26.4h5v4.6h-5zM0 -21.8h5v4.8h-5zM10 -21.8h5v4.8h-5z" fill="#14171A"/>';

/** Le personnage qui parcourt le tracé, dans un rond blanc : à vélo ou à pied, maillot turquoise. */
const WHO = {
  bike:
    '<g class="wm-rider"><g fill="none" stroke="#14171A" stroke-width="1.8"><circle cx="-6" cy="4" r="4.6"/><circle cx="6.5" cy="4" r="4.6"/><path d="M-6 4 L-1 -2 L4 -2 L6.5 4 M-1 -2 L1 4 L-6 4"/></g>' +
    '<path d="M-2 -3 Q1 -8 5 -7" stroke="#0CA678" stroke-width="3.6" fill="none" stroke-linecap="round"/><circle cx="6" cy="-9" r="2.8" fill="#14171A"/></g>',
  run:
    '<g class="wm-runner" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M-1 1 L-4 6 L-9 6 M-1 1 L4 4 L3 10" stroke="#14171A" stroke-width="2.4"/>' +
    '<path d="M2 -6 L-1 1" stroke="#0CA678" stroke-width="3.8"/><path d="M2 -5 L-4 -4 L-6 -1 M2 -5 L6 -1 L9 -3" stroke="#14171A" stroke-width="2"/><circle cx="4" cy="-9.5" r="2.8" fill="#14171A"/></g>',
} as const;

/**
 * Les tracés des parcours, celui mis en avant illuminé avec son départ et son personnage, les zones à toucher et la tige
 * de chaque pastille. Redessiné à chaque mise en avant, sans toucher au décor.
 */
export function drawRoutes(frame: MapFrame, routes: Routes, highlighted: string, sport: 'bike' | 'run', still = false): string {
  const { width: W, height: H, unit: u } = frame;
  const line = (d: string, w: number, color: string, extra = '', child = '') =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(w * u)}" stroke-linejoin="round" stroke-linecap="round" ${extra}>${child}</path>`;
  const out: string[] = [
    `<defs><filter id="wm-sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="${n(4 * u)}" stdDeviation="${n(3 * u)}" flood-color="#2B3A1E" flood-opacity=".38"/></filter></defs>`,
  ];

  // Le parcours mis en avant en dernier : il passe au-dessus des autres. Le stade, lui, reste par-dessus le vélodrome qui l'entoure.
  const rank = (id: string) => (id === 'stade' ? 2 : Number(id === highlighted));
  const ids = Object.keys(routes).sort((a, b) => rank(a) - rank(b));
  for (const id of ids) {
    const spot = MAP_SPOTS[id]!;
    const on = id === highlighted;
    if (id === 'velodrome') {
      const x = n(spot.center[0] * W);
      const y = n(spot.center[1] * H);
      if (on) out.push(`<ellipse cx="${x}" cy="${y}" rx="${n(56 * u)}" ry="${n(38 * u)}" fill="#FFE066" opacity=".85"/>`);
      out.push(`<g class="wm-hit-icon" data-id="${id}" transform="translate(${x} ${y}) scale(${n(1.35 * u)})" filter="url(#wm-sh)">${velodromeIcon(on ? ON : spot.color, 1)}</g>`);
      continue;
    }
    if (id === 'stade') {
      // Au cœur du vélodrome, à sa vraie place : un anneau de tartan et ses couloirs, sans tracé à suivre.
      const x = n(spot.center[0] * W);
      const y = n(spot.center[1] * H);
      const ring = (rx: number, ry: number, attrs: string) => `<rect x="${n(-rx * u)}" y="${n(-ry * u)}" width="${n(2 * rx * u)}" height="${n(2 * ry * u)}" rx="${n(ry * u)}" ${attrs}/>`;
      if (on) out.push(`<ellipse cx="${x}" cy="${y}" rx="${n(34 * u)}" ry="${n(24 * u)}" fill="#FFE066" opacity=".9"/>`);
      out.push(`<g class="wm-hit-icon" data-id="${id}" transform="translate(${x} ${y})">${ring(23, 13, `fill="${on ? ON : spot.color}" stroke="#fff" stroke-width="${n(2 * u)}"`)}${ring(18, 8.5, 'fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1"')}${ring(13, 5, 'fill="#69B34C"')}</g>`);
      continue;
    }
    const d = pathOf(routes[id]!);
    if (on) out.push(line(d, 27, '#FFE066', 'opacity=".65"'), line(d, 18, '#fff'));
    out.push('<g filter="url(#wm-sh)">');
    if (id === 'arc-en-ciel') out.push(...RAINBOW.map((c, i) => line(d, (on ? 14 : 11) - i * (on ? 2.1 : 1.7), c)));
    else out.push(line(d, on ? 14 : 9, '#fff'), line(d, on ? 9 : 5, on ? ON : spot.color));
    out.push('</g>');
    // Des tirets qui avancent ; pas sur les lacets de l'Alpe, où ils brouillent le tracé.
    if (on && id !== 'alpe-dhuez') {
      const run = still ? '' : `<animate attributeName="stroke-dashoffset" from="0" to="${-n(12 * u)}" dur="0.8s" repeatCount="indefinite"/>`;
      out.push(line(d, 1.8, '#fff', `stroke-dasharray="${n(2 * u)} ${n(10 * u)}"`, run));
    }
    out.push(`<path class="wm-hit" data-id="${id}" d="${d}"/>`);
  }

  // Sur le parcours mis en avant : le départ et le personnage (les pistes n'en ont pas besoin).
  if (highlighted !== 'velodrome' && highlighted !== 'stade') {
    const route = routes[highlighted]!;
    const [x, y] = route[0]!;
    out.push(`<g transform="translate(${n(x)} ${n(y)}) scale(${n(u)})">${FLAG}</g>`);
    // Sans animations, il n'a pas de trajet à suivre : on le pose plus loin sur le tracé, à l'écart du drapeau.
    const [px, py] = route[Math.floor(route.length * 0.3)]!;
    const place = still
      ? `<g class="wm-who" transform="translate(${n(px)} ${n(py)})">`
      : `<g class="wm-who"><animateMotion dur="${highlighted === 'tremblant' ? 34 : 20}s" repeatCount="indefinite" path="${pathOf(route)}"/>`;
    out.push(`${place}<g transform="translate(0 ${-n(4 * u)}) scale(${n(u * 1.15)})" filter="url(#wm-sh)"><circle r="15" fill="#fff"/>${WHO[sport]}</g></g>`);
  }

  // La tige de chaque pastille jusqu'à son tracé.
  for (const id of Object.keys(routes)) {
    if (id === 'velodrome') continue;
    const [px, py] = [MAP_SPOTS[id]!.pin[0] * W, MAP_SPOTS[id]!.pin[1] * H];
    const [ax, ay] = closest(routes[id]!, px, py);
    const on = id === highlighted;
    out.push(`<path d="M${n(px)} ${n(py)} L${n(ax)} ${n(ay)}" stroke="${on ? ON : '#fff'}" stroke-width="${n(3 * u + 0.5)}" stroke-linecap="round"/><circle cx="${n(ax)}" cy="${n(ay)}" r="${n(5.5 * u + 0.5)}" fill="${on ? ON : '#fff'}" stroke="#14171A" stroke-width="${n(1.6 * u)}"/>`);
  }

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${out.join('')}</svg>`;
}
