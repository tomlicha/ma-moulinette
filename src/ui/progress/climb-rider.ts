import type { Paints, PaintZone, Slot } from '../../domain/progress/wardrobe/pieces';
import { hex, luminance } from './climb-color';
import { ORIGIN_SWATCH } from './closet-model';

/** Le cycliste dessiné sur la montée, dans sa tenue : les couleurs du vestiaire, ou celles d'origine. Dessin issu de nos seuls nombres. */

const INK = '#14171a';
const SKIN = '#e8ad7d';
const SKIN_BACK = '#c98e63';

const SLOT_OF: Partial<Record<PaintZone, Slot>> = { jersey: 'jersey', shorts: 'shorts', helmet: 'helmet', lens: 'lens', shoe: 'shoe', sock: 'sock', glove: 'glove', frame: 'frame', tape: 'tape', saddle: 'saddle', rubber: 'tyre' };

function colour(paints: Paints, zone: PaintZone): string {
  const paint = paints[zone];
  return paint ? hex(paint.color) : ORIGIN_SWATCH[SLOT_OF[zone]!];
}

const limb = (d: string, fill: string, width: number) => `<path d="${d}" stroke="${INK}" stroke-width="${width + 2.5}"/><path d="${d}" stroke="${fill}" stroke-width="${width}"/>`;

function wheel(cx: number, rubber: string): string {
  const spokes = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    return `M${cx} -26 L${(cx + 19 * Math.cos(a)).toFixed(1)} ${(-26 + 19 * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  return `<path d="${spokes}" stroke="#8d949c" stroke-width="1"/><circle cx="${cx}" cy="-26" r="24" stroke="${rubber}" stroke-width="4.5"/><circle cx="${cx}" cy="-26" r="18.5" stroke="#2b3038" stroke-width="6"/><circle cx="${cx}" cy="-26" r="18.5" stroke="#fff" stroke-opacity=".35" stroke-width="1"/><circle cx="${cx}" cy="-26" r="4" fill="${INK}"/>`;
}

export function riderSvg(paints: Paints, at: { x: number; y: number; angle: number; scale: number }): string {
  const c = (zone: PaintZone) => colour(paints, zone);
  const frame = c('frame');
  const edge = luminance(frame) < 0.2 ? '#fff6e0' : INK;
  const tubes = 'M-41 -26 L-18 -60 L23 -61 L0 -24 Z M-41 -26 L0 -24 M23 -61 L41 -26';
  return `<g class="cb-rider" transform="translate(${at.x} ${at.y}) rotate(${at.angle.toFixed(1)}) scale(${at.scale})" fill="none" stroke-linecap="round" stroke-linejoin="round">
<ellipse cx="0" cy="1" rx="70" ry="5.5" fill="#000" opacity=".22"/>
<path d="M-96 -62 L-72 -62 M-104 -46 L-76 -46 M-92 -30 L-74 -30" stroke="#fff" stroke-opacity=".7" stroke-width="3"/>
${wheel(-41, c('rubber'))}${wheel(41, c('rubber'))}
${limb('M-19 -72 L7 -57 L-4 -27', SKIN_BACK, 7)}${limb('M-19 -72 L7 -57', c('shorts'), 10)}${limb('M-2 -37 L-4 -28', c('sock'), 7)}${limb('M-8 -26 L4 -24', c('shoe'), 6)}
<path d="${tubes}" stroke="${edge}" stroke-width="7.5"/><path d="${tubes} M-18 -60 L-21 -69 M23 -61 L20 -71" stroke="${frame}" stroke-width="5"/>
<path d="M20 -71 L31 -72 Q37 -70 34 -63" stroke="${c('tape')}" stroke-width="4"/><path d="M-30 -71 L-12 -70" stroke="${c('saddle')}" stroke-width="5.5"/><circle cx="0" cy="-24" r="8" fill="${INK}"/>
<path d="M-27 -77 Q-23 -92 -4 -99 Q10 -104 20 -99 Q24 -92 16 -87 Q2 -86 -6 -74 Q-14 -66 -24 -69 Z" fill="${c('jersey')}" stroke="${INK}" stroke-width="2"/>
<path d="M-24 -81 Q-10 -96 12 -100" stroke="#fff" stroke-opacity=".55" stroke-width="2.5"/>
<path d="M-27 -77 Q-26 -68 -18 -66 L-8 -72 L-17 -84 Z" fill="${c('shorts')}"/>
${limb('M-18 -74 L-1 -49 L5 -28', SKIN, 8.5)}${limb('M-18 -74 L-3 -52', c('shorts'), 12)}${limb('M3 -38 L5 -29', c('sock'), 8)}${limb('M2 -25 L15 -22', c('shoe'), 6.5)}
${limb('M10 -94 L21 -82 L30 -72', SKIN, 6)}${limb('M9 -95 L18 -85', c('jersey'), 9)}<circle cx="31" cy="-71" r="4.5" fill="${c('glove')}" stroke="${INK}" stroke-width="1.5"/>
<path d="M20 -104 Q22 -117 36 -112 Q39 -102 31 -97 Q23 -96 20 -104 Z" fill="${SKIN}" stroke="${INK}" stroke-width="1.5"/>
<path d="M12 -108 Q18 -130 38 -121 Q45 -117 45 -111 L35 -113 L28 -108 L17 -106 Z" fill="${c('helmet')}" stroke="${INK}" stroke-width="2"/>
${paints.glasses === 'none' ? '' : `<path d="M28 -108 L39 -109 L37 -104 L30 -104 Z" fill="${c('lens')}" stroke="${INK}" stroke-width="1.5"/>`}
</g>`;
}
