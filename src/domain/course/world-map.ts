/**
 * La carte des parcours illustrée (docs/superpowers/specs/2026-12-23-carte-parcours-design.md) : où chaque parcours se
 * pose dans le monde dessiné, et comment ce monde tient dans la fenêtre. Géométrie pure, sans DOM.
 */

/** La place d'un parcours, en fractions du cadre. La carte n'est pas à l'échelle : chaque tracé est ajusté à sa zone. */
export interface MapSpot {
  /** Centre et taille de la zone où tient le tracé. */
  center: [number, number];
  size: [number, number];
  /** Centre de la pastille du parcours. */
  pin: [number, number];
  color: string;
  /** Pas d'échantillonnage du tracé, en m : plus grand, plus lisse (les longs parcours). */
  stepM: number;
}

/** Une entrée par parcours de `WORLDS` : un test refuse un parcours sans place. */
export const MAP_SPOTS: Record<string, MapSpot> = {
  col: { center: [0.46, 0.535], size: [0.12, 0.3], pin: [0.325, 0.5], color: '#D9480F', stepM: 40 },
  rive: { center: [0.34, 0.775], size: [0.1, 0.18], pin: [0.232, 0.735], color: '#1864AB', stepM: 40 },
  velodrome: { center: [0.605, 0.535], size: [0.07, 0.07], pin: [0.615, 0.38], color: '#6D4AFF', stepM: 10 },
  'arc-en-ciel': { center: [0.475, 0.165], size: [0.19, 0.21], pin: [0.315, 0.185], color: '#9775FA', stepM: 40 },
  'alpe-dhuez': { center: [0.15, 0.525], size: [0.16, 0.27], pin: [0.092, 0.268], color: '#7048E8', stepM: 70 },
  tremblant: { center: [0.85, 0.3], size: [0.17, 0.31], pin: [0.705, 0.185], color: '#0B7285', stepM: 350 },
  montreal: { center: [0.63, 0.765], size: [0.115, 0.22], pin: [0.522, 0.835], color: '#C2255C', stepM: 40 },
  // La piste d'athlétisme, au centre du vélodrome : montrée à pied seulement.
  stade: { center: [0.605, 0.535], size: [0.024, 0.022], pin: [0.545, 0.645], color: '#E8590C', stepM: 10 },
};

export interface MapFrame {
  /** Taille du dessin, en unités de la carte. */
  width: number;
  height: number;
  /** Fenêtre basse (téléphone couché) : disposition resserrée. */
  phone: boolean;
  /** Échelle du décor et des traits. */
  unit: number;
  /** Ce qui amène le dessin dans la fenêtre : mise à l'échelle et marges de centrage, en px. */
  scale: number;
  left: number;
  top: number;
  /** Ce que le décor dessine au-delà du cadre, en unités de la carte, pour atteindre les bords de la fenêtre. */
  bleed: { x: number; y: number };
}

const PHONE_MAX_H = 520;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** `inset` : les bandes latérales d'une encoche ; le cadre (pastilles, fiche) tient entre elles, le décor les couvre. */
export function mapFrame(windowW: number, viewportH: number, inset = { left: 0, right: 0 }): MapFrame {
  const viewportW = windowW - inset.left - inset.right;
  const phone = viewportH < PHONE_MAX_H;
  const base = phone ? 390 : 800;
  const width = Math.round(clamp((base * viewportW) / viewportH, phone ? 760 : 1200, phone ? 900 : 1500));
  // Fenêtre plus carrée que le monde : il grandit en hauteur, dans la limite de 15 %.
  const height = Math.round(clamp((width * viewportH) / viewportW, base, base * 1.15));
  const unit = phone ? 0.66 : Math.min(width / 1280, height / 800);
  const scale = Math.min(viewportW / width, viewportH / height);
  const left = inset.left + (viewportW - width * scale) / 2;
  const top = (viewportH - height * scale) / 2;
  // Un centième de tolérance : les erreurs d'arrondi ne font pas une marge.
  const beyond = (px: number) => Math.max(0, Math.ceil(px / scale - 0.01));
  return { width, height, phone, unit, scale, left, top, bleed: { x: beyond(Math.max(left, windowW - left - width * scale)), y: beyond(top) } };
}

/** Le tracé ajusté à sa zone, proportions gardées, nord en haut (z croît vers le sud, comme y). */
export function projectRoute(points: readonly { x: number; z: number }[], spot: MapSpot, frame: MapFrame): [number, number][] {
  const xs = points.map((p) => p.x);
  const zs = points.map((p) => p.z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const k = Math.min((spot.size[0] * frame.width) / (x1 - x0 || 1), (spot.size[1] * frame.height) / (z1 - z0 || 1));
  const cx = spot.center[0] * frame.width;
  const cy = spot.center[1] * frame.height;
  return points.map((p) => [cx + (p.x - (x0 + x1) / 2) * k, cy + (p.z - (z0 + z1) / 2) * k]);
}

/** La place que prend la pastille (illustration et nom), en unités de la carte : pour vérifier qu'aucune n'en couvre une autre. */
export function pinBox(spot: MapSpot, frame: MapFrame): { x: number; y: number; w: number; h: number } {
  const [w, h] = frame.phone ? [110, 72] : [150, 135];
  return { x: spot.pin[0] * frame.width - w / 2, y: spot.pin[1] * frame.height - h / 2, w, h };
}
