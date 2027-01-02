import type { Paint, PaintZone, Paints, Piece, Slot } from '../../domain/progress/wardrobe/pieces';
import { hex, shade } from './climb-color';
import { CLIMB_WINDOWS, GLASSES_ART, LEATHER_COLOUR, leatherArt, pursuitArt, retroArt, VISOR_ART } from './piece-art';
import { shoeShape } from './piece-art-shoe';
import { sockArt, sockDesign } from './piece-art-sock';

/**
 * Le dessin d'une case du vestiaire (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : la pièce avec toutes
 * ses couleurs, zone par zone (le maillot, ses manches et sa bande ; le casque et son liseré ; le vélo entier pour un
 * cadre), un reflet pour un métal. Sans pièce : l'origine, aux couleurs par défaut des modèles. Dessin issu de nos seules
 * données.
 */

/** Les couleurs par défaut des modèles (render/core/asset-contract.ts : DEFAULT_FINISH), zone par zone. */
const ORIGIN: Record<PaintZone, Paint> = {
  jersey: { color: 0x5be3c9 },
  jerseyAlt: { color: 0x14202e },
  jerseyAccent: { color: 0xf4f4f0 },
  shorts: { color: 0x16181d },
  shortsBand: { color: 0xf4f4f0 },
  sock: { color: 0x5be3c9 },
  shoe: { color: 0xf4f4f0 },
  glove: { color: 0xd9a47e },
  helmet: { color: 0xf4f4f0 },
  helmetAlt: { color: 0x5be3c9 },
  lens: { color: 0xff8a3c, metalness: 0.6 },
  frame: { color: 0x5be3c9 },
  frameAlt: { color: 0x14202e },
  tape: { color: 0x16181d },
  saddle: { color: 0x16181d },
  rubber: { color: 0x141518 },
  leather: { color: 0x2c292a },
};

/** Les zones qu'une pièce de l'emplacement peut peindre : les autres restent à l'origine dans sa case. */
const ZONES: Record<Slot, readonly PaintZone[]> = {
  jersey: ['jersey', 'jerseyAlt', 'jerseyAccent'],
  shorts: ['shorts'],
  helmet: ['helmet', 'helmetAlt'],
  // Le modèle prend la couleur portée.
  helmetmodel: [],
  leather: ['leather'],
  glasses: [],
  lens: ['lens'],
  shoe: ['shoe'],
  sock: ['sock'],
  glove: ['glove'],
  frame: ['frame', 'frameAlt'],
  tape: ['tape'],
  saddle: ['saddle'],
  tyre: ['rubber'],
  // Le vélo et ses options n'ont pas de couleur à eux : ils prennent celles de la tenue (La Classique a les siennes).
  bike: [],
  wheels: [],
  frontwheel: [],
  wheel: [],
  frontbottle: [],
  rearbottle: [],
};

const DARK = '#14171a';
const GREY = '#8b9099';
/** Les reflets d'une page entière partagent un espace de noms : chaque dessin a les siens. */
let seq = 0;

/**
 * La case d'un emplacement : la pièce `piece` (ou l'origine), et autour d'elle ce qui est porté (`around` : la couleur des
 * verres pour une paire de lunettes).
 */
export function tileArt(slot: Slot, piece: Piece | undefined, around: Paints = {}): string {
  const defs: string[] = [];
  const zone = (z: PaintZone): string => {
    const own = ZONES[slot].includes(z);
    const p = (own ? piece?.paint[z] : around[z]) ?? ORIGIN[z];
    const c = hex(p.color);
    if ((p.metalness ?? 0) < 0.5) return c;
    const id = `pt${++seq}`;
    defs.push(
      `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="6" y1="6" x2="42" y2="42"><stop offset="0" stop-color="${shade(c, 0.6)}"/><stop offset=".45" stop-color="${c}"/><stop offset="1" stop-color="${shade(c, -0.4)}"/></linearGradient>`,
    );
    return `url(#${id})`;
  };
  const body = draw(slot, zone, piece, around);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" stroke="${DARK}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${body}</svg>`;
}

const JERSEY = 'M14 8 L22 5 Q24 10 26 5 L34 8 L43 17 L37 24 L33 21 L33 43 L15 43 L15 21 L11 24 L5 17 Z';
const SHORTS = 'M13 8 L35 8 L40 40 L28 41 L24 22 L20 41 L8 40 Z';
const HELMET = 'M5 31 Q6 11 27 11 Q43 13 44 28 L37 28 L34 34 L28 29 L10 34 Z';

function draw(slot: Slot, zone: (z: PaintZone) => string, piece: Piece | undefined, around: Paints): string {
  switch (slot) {
    case 'jersey':
      return [
        `<path d="${JERSEY}" fill="${zone('jersey')}"/>`,
        `<path d="M40.5 14.5 L43 17 L37 24 L34.5 21.5 Z M7.5 14.5 L5 17 L11 24 L13.5 21.5 Z" fill="${zone('jerseyAlt')}"/>`,
        `<path d="M22 5 Q24 10 26 5" fill="none" stroke="${zone('jerseyAlt')}" stroke-width="2.4"/>`,
        `<rect x="15" y="25" width="18" height="4.5" fill="${zone('jerseyAccent')}" stroke="none"/>`,
        piece?.logo ? `<path data-logo d="M27.5 12 h4 v3.2 q0 2.4 -2 3.3 q-2 -0.9 -2 -3.3 Z" fill="#f2c14e" stroke-width=".8"/>` : '',
        `<path d="${JERSEY}" fill="none"/>`,
      ].join('');
    case 'shorts': {
      const s = zone('shorts');
      return [
        `<path d="${SHORTS}" fill="${s}"/>`,
        `<path d="M13 8 L35 8 L35.5 11.5 L12.5 11.5 Z" fill="${DARK}" fill-opacity=".35" stroke="none"/>`,
        `<path d="M8.4 37 L19.6 38 L20 41 L8 40 Z M28.4 38 L39.6 37 L40 40 L28 41 Z" fill="#f4f4f0"/>`,
      ].join('');
    }
    case 'helmet':
    case 'helmetmodel': {
      // La case d'une couleur montre le modèle porté ; celle d'un modèle, le sien.
      const model = slot === 'helmet' ? around.helmetModel : piece?.shape?.helmetModel;
      if (model === 'chrono' || model === 'screen') {
        const art = VISOR_ART[model];
        return [
          `<path d="${art.shell}" fill="${zone('helmet')}"/>`,
          `<path d="${art.stripe}" fill="${zone('helmetAlt')}" stroke="none"/>`,
          `<path d="${art.visor}" fill="${zone('lens')}"/>`,
          `<path d="${art.cover}" fill="${DARK}" stroke="none"/>`,
          `<path d="${art.vents}" fill="none" stroke="${DARK}" stroke-width="2.2"/>`,
        ].join('');
      }
      if (model === 'leather') {
        // La couleur de casque ne repeint pas le cuir.
        return leatherArt(around.leather ? hex(around.leather.color) : LEATHER_COLOUR);
      }
      if (model === 'retro') return retroArt(zone('helmet'));
      if (model === 'tt89') return pursuitArt(zone('helmet'), zone('helmetAlt'));
      return [
        `<path d="${HELMET}" fill="${zone('helmet')}"/>`,
        `<path d="M9 22 Q14 13 27 12.5 Q38 13.5 42 21 L38.5 22.5 Q33 16.5 27 16.5 Q16.5 16.5 12.5 24 Z" fill="${zone('helmetAlt')}"/>`,
        model === 'climb'
          ? `<g fill="${DARK}" stroke="none">${CLIMB_WINDOWS}</g>`
          : `<path d="M18 20 L22.5 17.5 M26 17.5 L31 18 M34 19.5 L37 22.5" stroke="${DARK}" stroke-width="2.2"/>`,
        `<path d="M10 34 L28 29 L34 34" fill="none" stroke="#111214" stroke-width="2"/>`,
      ].join('');
    }
    case 'leather':
      return leatherArt(zone('leather'));
    case 'glasses': {
      const model = piece?.shape?.glasses ?? 'shield';
      const lens = model === 'none' ? 'none' : zone('lens');
      return `<g fill="${lens}" stroke="#111214" stroke-width="2.2">${GLASSES_ART[model]}</g>`;
    }
    case 'lens':
      return `<path d="M4 18 L44 18 L42 29 Q35 36 27 28 L24 24 L21 28 Q13 36 6 29 Z" fill="${zone('lens')}" stroke="#111214" stroke-width="1.6"/>`;
    case 'shoe':
      return `<g stroke-width=".8">${shoeShape(zone('shoe'))}</g>`;
    case 'sock':
      // Le métal garde son reflet sur la maille ; les tons qui tranchent viennent de la couleur de la pièce.
      return sockArt(hex((piece?.paint.sock ?? ORIGIN.sock).color), sockDesign(piece?.id), zone('sock'));
    case 'glove':
      return `<path d="M14 44 L14 28 L7 21 Q8 16 13 18 L17 22 L17 8 Q20 4 23 8 L23 19 L24 6 Q27 3 30 6 L30 19 L31 9 Q34 6 37 9 L36 30 L33 44 Z" fill="${zone('glove')}"/>`;
    case 'frame': {
      const main = zone('frame');
      const alt = zone('frameAlt');
      return [
        `<g fill="none" stroke="${hex(ORIGIN.rubber.color)}" stroke-width="2.2"><circle cx="11" cy="33" r="8.5"/><circle cx="37" cy="33" r="8.5"/></g>`,
        `<path d="M11 33 L21 33 M11 33 L18.5 17 M34 20 L37 33" fill="none" stroke="${alt}" stroke-width="2.6"/>`,
        `<path d="M18 15 L33 15 L34 20 L21 33 L18 15" fill="none" stroke="${main}" stroke-width="3.4"/>`,
        `<path d="M15.5 12.5 L21.5 12.5 M33 15 L32 11 L36 10" fill="none" stroke="${DARK}" stroke-width="2"/>`,
      ].join('');
    }
    case 'tape':
      return [
        `<path d="M24 26 L24 40" stroke="${GREY}" stroke-width="3"/>`,
        `<path d="M8 14 L28 14 Q42 16 40 28 Q38 40 24 38" fill="none" stroke="${zone('tape')}" stroke-width="7"/>`,
      ].join('');
    case 'saddle':
      return [
        `<path d="M20 29 L23 40 M30 27.5 L26 40" stroke="${GREY}" stroke-width="2"/>`,
        `<path d="M4 20 Q14 15 24 19 L45 22 Q44 27 32 27 L22 30 Q8 32 4 20 Z" fill="${zone('saddle')}"/>`,
      ].join('');
    case 'bike': {
      const main = zone('frame');
      const alt = zone('frameAlt');
      const rubber = hex(ORIGIN.rubber.color);
      if (piece?.shape?.bike === 'classic') {
        // Le vélo acier garde ses couleurs : tube du dessus droit, fourche chromée, selle en cuir, guidon courbé.
        const own = (z: PaintZone) => hex((piece.paint[z] ?? ORIGIN[z]).color);
        return [
          `<g fill="none" stroke="${rubber}" stroke-width="2.4"><circle cx="11" cy="33" r="8.5"/><circle cx="37" cy="33" r="8.5"/></g>`,
          `<path d="M33 18 Q34 27 37.5 33" fill="none" stroke="${own('frameAlt')}" stroke-width="2.4"/>`,
          `<path d="M11 33 L17 18 L33 18 L23 33 Z M17 18 L23 33 M17 18 L16 14" fill="none" stroke="${own('frame')}" stroke-width="2.8"/>`,
          `<path d="M12.5 13 L20 13" fill="none" stroke="${own('saddle')}" stroke-width="3"/>`,
          `<path d="M33 18 L32.5 14 L39 14 Q43 16 40 20 L37.5 20" fill="none" stroke="${own('tape')}" stroke-width="2.6"/>`,
        ].join('');
      }
      if (piece?.shape?.bike !== 'tri') return draw('frame', zone, undefined, around);
      return [
        `<g fill="none" stroke="${rubber}" stroke-width="2.4"><circle cx="11" cy="33" r="8.5"/><circle cx="37" cy="33" r="8.5"/></g>`,
        `<path d="M11 33 L22 33 M11 33 L17.5 19 M33 21 L37 33" fill="none" stroke="${alt}" stroke-width="3"/>`,
        `<path d="M17 18 L33 17 L22 33 L17 18" fill="none" stroke="${main}" stroke-width="4.4"/>`,
        `<path d="M14.5 15.5 L20.5 15.5 M33 17 L33 13 L38 13 L45 9" fill="none" stroke="${DARK}" stroke-width="2"/>`,
      ].join('');
    }
    case 'wheels': {
      const tyre = `<circle cx="24" cy="24" r="18" fill="none" stroke="${zone('rubber')}" stroke-width="4"/>`;
      const hub = `<circle cx="24" cy="24" r="3" fill="${GREY}"/>`;
      if (!piece?.shape?.wheels) return `<g stroke="${GREY}" stroke-width=".9"><path d="M24 8 L24 40 M8 24 L40 24 M12.7 12.7 L35.3 35.3 M35.3 12.7 L12.7 35.3"/></g>${tyre}${hub}`;
      return [
        `<circle cx="24" cy="24" r="12.5" fill="none" stroke="#22262d" stroke-width="7"/>`,
        `<path d="M24 11.5 A12.5 12.5 0 0 1 36.5 24" fill="none" stroke="#f4f4f0" stroke-width="2.4"/>`,
        `<path d="M24 15 L24 33 M16.2 19.5 L31.8 28.5 M16.2 28.5 L31.8 19.5" fill="none" stroke="${DARK}" stroke-width="1.2"/>`,
        tyre,
        hub,
      ].join('');
    }
    case 'frontwheel': {
      const tyre = `<circle cx="24" cy="24" r="18" fill="none" stroke="${zone('rubber')}" stroke-width="4"/>`;
      const hub = `<circle cx="24" cy="24" r="3" fill="${GREY}"/>`;
      if (!piece?.shape?.batons) return `<g stroke="${GREY}" stroke-width=".9"><path d="M24 8 L24 40 M8 24 L40 24 M12.7 12.7 L35.3 35.3 M35.3 12.7 L12.7 35.3"/></g>${tyre}${hub}`;
      return [`<path d="M24 24 L24 8 M24 24 L10.1 32 M24 24 L37.9 32" fill="none" stroke="#22262d" stroke-width="4.5"/>`, tyre, `<circle cx="24" cy="24" r="14.5" fill="none" stroke="${zone('frame')}" stroke-width="2"/>`, hub].join('');
    }
    case 'wheel': {
      const tyre = `<circle cx="24" cy="24" r="18" fill="none" stroke="${zone('rubber')}" stroke-width="4"/>`;
      const hub = `<circle cx="24" cy="24" r="3" fill="${GREY}"/>`;
      if (!piece?.shape?.disc) return `<g stroke="${GREY}" stroke-width=".9"><path d="M24 8 L24 40 M8 24 L40 24 M12.7 12.7 L35.3 35.3 M35.3 12.7 L12.7 35.3"/></g>${tyre}${hub}`;
      return [
        `<circle cx="24" cy="24" r="16.5" fill="#22262d" stroke="none"/>`,
        `<path d="M24 11 A13 13 0 0 1 37 24 M24 37 A13 13 0 0 1 11 24" fill="none" stroke="${zone('frame')}" stroke-width="4"/>`,
        tyre,
        hub,
      ].join('');
    }
    case 'frontbottle': {
      // Le réservoir aéro, nez rond devant, queue fine, sa paille montant vers la bouche.
      const worn = piece !== undefined;
      const fill = worn ? zone('frame') : 'none';
      const dash = worn ? '' : ' stroke-dasharray="3 3"';
      const body = 'M5 30 Q16 23 30 22 Q43 22 44 29 Q43 38 28 39 Q17 38 5 30 Z';
      const belly = 'M5 30 Q24 30 43.5 31 Q41 38 28 39 Q17 38 5 30 Z';
      return `<path d="${body}" fill="${fill}"${dash}/>${worn ? `<path d="${belly}" fill="${DARK}" stroke="none"/><path d="M35 23 Q37 10 27 9" fill="none" stroke="${DARK}" stroke-width="2.4"/>` : ''}`;
    }
    case 'rearbottle': {
      // Le bidon, penché derrière la selle : corps clair, bande à la couleur du cadre, bouchon et tétine.
      const worn = piece !== undefined;
      const dash = worn ? '' : ' stroke-dasharray="3 3"';
      const body = 'M17 44 Q16 44 16 41 L16 27 Q19 25 16 22 L16 18 Q16 14 20 14 L28 14 Q32 14 32 18 L32 22 Q29 25 32 27 L32 41 Q32 44 31 44 Z';
      const band = `<path d="M16 30 L32 30 L32 39 L16 39 Z" fill="${zone('frame')}" stroke="none"/>`;
      const cap = `<path d="M19 14 L19 9 L29 9 L29 14 Z M22 9 L22 4 L26 4 L26 9 Z" fill="${DARK}"/>`;
      return `<g transform="rotate(-35 24 24)"><path d="${body}" fill="${worn ? '#f4f4f0' : 'none'}"${dash}/>${worn ? band + cap : ''}</g>`;
    }
    case 'tyre':
      return [
        `<g stroke="${GREY}" stroke-width=".9"><path d="M24 11 L24 37 M11 24 L37 24 M14.8 14.8 L33.2 33.2 M33.2 14.8 L14.8 33.2"/></g>`,
        `<circle cx="24" cy="24" r="13" fill="none" stroke="#b9bec6" stroke-width="2"/>`,
        `<circle cx="24" cy="24" r="17" fill="none" stroke="${zone('rubber')}" stroke-width="6"/>`,
        `<circle cx="24" cy="24" r="2.5" fill="${GREY}"/>`,
      ].join('');
  }
}
