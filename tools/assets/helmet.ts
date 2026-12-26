/**
 * Les coques des casques, en distances (repère de la tête, m d'une tête réelle) : `helmetShell` construit un casque à
 * partir de son dessin (`HelmetDesign`). Une coque basse ou ronde, un pan arrière coupé, un bord qui suit le visage, une
 * mousse noire en retrait, et des ouvertures creusées jusqu'à elle.
 */
import { REGION, type RegionName } from '../../src/render/core/asset-contract.ts';
import { keys, smooth } from './mesh.ts';
import { capsule, smax, toPolyline, type V3 } from './sdf.ts';

type Sdf = (x: number, y: number, z: number) => number;
type Point = [number, number];

/** Ouvertures en lame : des points de la coque (direction, rayon) d'avant en arrière, effilées aux bouts. */
export type Blade = [number, number, number, number][];

/**
 * Ouverture à bords droits, dessinée à plat puis percée à travers la coque depuis un côté : `side` de profil (z, y,
 * des deux côtés) et `rear` de dos (x, y).
 */
export interface Panel {
  from: 'side' | 'rear';
  poly: Point[];
}

export interface HelmetDesign {
  centre: V3;
  /** Demi-largeur, demi-hauteur, demi-longueurs vers l'avant et vers l'arrière. */
  r: { x: number; y: number; front: number; back: number };
  /** Exposant de la super-ellipse : 2 pour une ellipse, plus pour des épaules de coque marquées. */
  n: number;
  /** Ce que la coque perd vers l'arrière (largeur, hauteur) et vers le front (largeur), en part. */
  taper: { rearWidth: number; rearHeight: number; frontWidth: number; rearEnd: number };
  /** Pan arrière : un plan incliné, à `z` (à la hauteur 0,03), arrondi sur `round`. */
  tail: { z: number; slope: number; round: number };
  /** Hauteur du bord selon z, d'avant en arrière, relevé autour de l'oreille. */
  rim: [number, number][];
  /** Hauteur de mousse qui dépasse sous la peinture, selon z. */
  foam: [number, number][];
  /** Arêtes en relief, d'un côté (l'autre est son miroir), en directions depuis le centre. */
  ridges?: { lines: V3[][]; height: number; width: number; fade: Sdf };
  blades: Blade[];
  panels: Panel[];
  /** Jusqu'où les panneaux de chaque vue percent. */
  reach: { side: number; rear: (y: number) => number };
  /** Les fentes tombent droit vers le centre de la coque (flancs verticaux, fond plat) au lieu d'être rondes. */
  straight?: boolean;
  /** Profondeur des ouvertures : leur fond, noir, est la mousse. */
  ventDepth: number;
  /** Ce qu'aucune ouverture n'entame : le volume sous les ouvertures de ce casque, où les cheveux sont tassés. */
  floor?: HelmetDesign;
  /** Élargit tous les panneaux d'autant : des ponts plus fins. */
  grow?: number;
  /** Largeur du bandeau plein au-dessus du bord, qu'aucun panneau n'entame. */
  band?: number;
  /** Traverses à l'intérieur, sous les fentes : des cordes de la coque, en retrait, qu'on voit par les ouvertures. */
  struts?: V3[][];
  /** Triangles visés pour la coque, si ceux d'un casque ordinaire ne suffisent pas à ses découpes. */
  triangles?: number;
  /** Sous cette hauteur (selon z) et en arrière de `altFront`, la seconde couleur. */
  altLine: [number, number][];
  altFront: number;
  regions: { shell: RegionName; alt: RegionName; liner: RegionName };
}

export interface Helmet {
  /** La coque, ouvertures creusées. */
  solid: Sdf;
  /** Ce qu'elle couvre, ouvertures comprises. */
  cover: Sdf;
  /** Contour des ouvertures (négatif dedans), sans leur profondeur. */
  vents: Sdf;
  region: Sdf;
  /** Hauteur du bord : positif sous lui. */
  rimCut: (y: number, z: number) => number;
  triangles?: number;
}

/** Profondeur et demi-épaisseur des traverses intérieures. */
const STRUT_UNDER = 0.0065;
const STRUT_R = 0.0019;
/** Retrait de la mousse sous la peinture. */
const FOAM_STEP = 0.0028;

/** Courbe lissée par les points donnés (Catmull-Rom). */
function smoothLine(ctrl: V3[]): V3[] {
  const out: V3[] = [];
  for (let i = 0; i + 1 < ctrl.length; i++) {
    const [a, b, c, d] = [ctrl[Math.max(0, i - 1)]!, ctrl[i]!, ctrl[i + 1]!, ctrl[Math.min(ctrl.length - 1, i + 2)]!];
    for (let k = 0; k < 6; k++) {
      const t = k / 6;
      out.push([0, 1, 2].map((j) => 0.5 * (2 * b[j]! + (c[j]! - a[j]!) * t + (2 * a[j]! - 5 * b[j]! + 4 * c[j]! - d[j]!) * t * t + (3 * b[j]! - a[j]! - 3 * c[j]! + d[j]!) * t * t * t)) as V3);
    }
  }
  out.push(ctrl[ctrl.length - 1]!);
  return out;
}

/** Distance à un polygone convexe (négative dedans), quel que soit le sens de ses sommets. */
function inPolygon(x: number, y: number, poly: Point[]) {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i]!;
    const [bx, by] = poly[(i + 1) % poly.length]!;
    area += ax * by - bx * ay;
  }
  const way = area < 0 ? -1 : 1;
  let d = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i]!;
    const [bx, by] = poly[(i + 1) % poly.length]!;
    const l = Math.hypot(bx - ax, by - ay);
    d = Math.max(d, (way * ((x - ax) * (by - ay) - (y - ay) * (bx - ax))) / l);
  }
  return d;
}

export function helmetShell(h: HelmetDesign): Helmet {
  const { centre: C, r: R, n: N, taper } = h;
  const tailZ = (y: number) => h.tail.z + h.tail.slope * (y - 0.03);
  const shell: Sdf = (x, y, z) => {
    const rear = smooth(-0.01, taper.rearEnd, z); // 0 jusqu'aux oreilles, 1 au bout de la queue
    const width = R.x * (1 - taper.rearWidth * rear) * (1 - taper.frontWidth * smooth(0.04, 0.13, z));
    const height = R.y * (1 - taper.rearHeight * rear);
    const lz = z - C[2];
    const a = Math.abs((x - C[0]) / width);
    const b = Math.abs((y - C[1]) / height);
    const c = Math.abs(lz / (lz > 0 ? R.front : R.back));
    return (Math.pow(Math.pow(a, N) + Math.pow(b, N) + Math.pow(c, N), 1 / N) - 1) * R.x;
  };
  const rim = keys(h.rim);
  const rimCut = (y: number, z: number) => rim(z) + 0.007 * Math.exp(-(((z + 0.006) / 0.032) ** 2)) - y;
  const foam = keys(h.foam);

  /** Point de la coque dans la direction donnée (en fractions des demi-axes) depuis son centre. */
  const onShell = (dx: number, dy: number, dz: number): V3 => {
    const dir: V3 = [dx * R.x, dy * R.y, dz * (dz > 0 ? R.front : R.back)];
    let lo = 0;
    let hi = 2;
    for (let i = 0; i < 30; i++) {
      const t = (lo + hi) / 2;
      if (shell(C[0] + dir[0] * t, C[1] + dir[1] * t, C[2] + dir[2] * t) < 0) lo = t;
      else hi = t;
    }
    return [C[0] + dir[0] * lo, C[1] + dir[1] * lo, C[2] + dir[2] * lo];
  };

  const ridgeLines = (h.ridges?.lines ?? []).map((line) => smoothLine(line.map(([x, y, z]) => onShell(x, y, z))));
  /** Relief des arêtes : un profil en toit, à crête vive. */
  const ridges: Sdf = (x, y, z) => {
    if (!h.ridges) return 0;
    const p: V3 = [Math.abs(x), y, z];
    let near = Infinity;
    for (const line of ridgeLines) near = Math.min(near, toPolyline(p, line));
    const k = Math.max(0, 1 - near / h.ridges.width);
    return h.ridges.height * k * k * h.ridges.fade(x, y, z);
  };

  const blades = h.blades.map((list) => list.map(([x, y, z, radius]) => [onShell(x, y, z), radius] as const));
  const panelAt = (p: Panel, x: number, y: number, z: number) => {
    switch (p.from) {
      case 'side':
        return Math.abs(x) > h.reach.side ? inPolygon(z, y, p.poly) - (h.grow ?? 0) : Infinity;
      case 'rear':
        return z < h.reach.rear(y) ? inPolygon(x, y, p.poly) - (h.grow ?? 0) : Infinity;
    }
  };
  const far = (p: V3) => Math.hypot(p[0] - C[0], p[1] - C[1], p[2] - C[2]);
  const radii = blades.map((line) => line.map(([p]) => far(p)));
  const vents: Sdf = (x, y, z) => {
    let d = Infinity;
    const out = far([x, y, z]);
    for (let b = 0; b < blades.length; b++) {
      const line = blades[b]!;
      for (let i = 1; i < line.length; i++) {
        // Droite, la fente se mesure sur la coque : le point y est ramené le long du rayon qui le traverse.
        const k = h.straight ? (radii[b]![i - 1]! + radii[b]![i]!) / 2 / out : 1;
        d = Math.min(d, capsule(C[0] + (x - C[0]) * k, C[1] + (y - C[1]) * k, C[2] + (z - C[2]) * k, line[i - 1]![0], line[i]![0], line[i - 1]![1], line[i]![1]));
      }
    }
    let cut = Infinity;
    for (const p of h.panels) cut = Math.min(cut, panelAt(p, x, y, z));
    d = Math.min(d, h.band === undefined ? cut : Math.max(cut, rimCut(y, z) + h.band));
    return d;
  };

  const cover: Sdf = (x, y, z) => {
    let d = shell(x, y, z) - ridges(x, y, z);
    d = smax(d, tailZ(y) - z, h.tail.round); // pan arrière, arrondi
    const out = smooth(-foam(z) - 0.0018, -foam(z) + 0.0018, rimCut(y, z));
    return smax(d + FOAM_STEP * out, rimCut(y, z), 0.004);
  };
  const base = h.floor && helmetShell(h.floor);
  const floor: Sdf = base ? (x, y, z) => base.cover(x, y, z) + h.floor!.ventDepth : () => Infinity;
  const strutLines = (h.struts ?? []).map((line) =>
    line.map(([x, y, z]): V3 => {
      const p = onShell(x, y, z);
      const k = 1 - STRUT_UNDER / far(p);
      return [C[0] + (p[0] - C[0]) * k, C[1] + (p[1] - C[1]) * k, C[2] + (p[2] - C[2]) * k];
    }),
  );
  const struts: Sdf = (x, y, z) => {
    let d = Infinity;
    for (const line of strutLines) d = Math.min(d, toPolyline([x, y, z], line) - STRUT_R);
    return d;
  };
  const solid: Sdf = (x, y, z) => {
    const d = cover(x, y, z);
    const carved = smax(d, -Math.max(vents(x, y, z), -(d + h.ventDepth)), 0.0012);
    return Math.min(carved, floor(x, y, z), struts(x, y, z));
  };

  const altLine = keys(h.altLine);
  /** Zone de couleur : ouvertures et mousse sombres, bas des flancs et de la queue de la seconde couleur. */
  const region: Sdf = (x, y, z) => {
    if (struts(x, y, z) < 0.0008 && cover(x, y, z) < -0.002) return REGION.shellCore;
    if (vents(x, y, z) < 0.0012 || rimCut(y, z) > -foam(z)) return REGION[h.regions.liner];
    return REGION[z < h.altFront && y < altLine(z) ? h.regions.alt : h.regions.shell];
  };
  return { solid, cover, vents, region, rimCut, triangles: h.triangles };
}

/** Le bord et la mousse des casques de route : au-dessus des sourcils, relevé à l'oreille, bas sur la nuque. */
const ROAD_RIM: [number, number][] = [
  [-0.17, -0.03],
  [-0.1, -0.031], // nuque, sous l'occiput
  [-0.045, -0.004],
  [0, 0.018], // au-dessus de l'oreille
  [0.05, 0.036],
  [0.105, 0.049], // au-dessus des sourcils
  [0.15, 0.054],
];
const ROAD_FOAM: [number, number][] = [
  [-0.16, 0.016],
  [-0.08, 0.022],
  [-0.02, 0.011],
  [0.06, 0.008],
  [0.15, 0.008],
];

const bothSides = <T>(of: (s: 1 | -1) => T[]): T[] => [...of(1), ...of(-1)];

/**
 * Casque de route aéro du peloton d'aujourd'hui, celui d'origine : coque basse à arêtes vives, ouvertures en lames qui
 * s'effilent aux deux bouts, fenêtres sur le pan arrière.
 */
export const AERO: HelmetDesign = {
  centre: [0, 0.042, -0.018],
  r: { x: 0.098, y: 0.0985, front: 0.147, back: 0.138 },
  n: 2.3,
  taper: { rearWidth: 0.17, rearHeight: 0.27, frontWidth: 0.07, rearEnd: -0.135 },
  tail: { z: -0.128, slope: 0.3, round: 0.022 },
  rim: ROAD_RIM,
  foam: ROAD_FOAM,
  ridges: {
    lines: [
      [[0.2, 0.42, 1], [0.3, 0.85, 0.68], [0.36, 1, 0.2], [0.38, 1, -0.3], [0.34, 0.75, -0.9]],
      [[0.66, 0.2, 0.95], [0.95, 0.52, 0.55], [1, 0.62, 0.05], [1, 0.5, -0.45], [0.75, 0.34, -0.9]],
    ],
    height: 0.0035,
    width: 0.014,
    // Elles naissent et meurent à fleur de coque : au front comme à la queue, pas de bosse.
    fade: (_x, _y, z) => smooth(0.11, 0.05, z) * smooth(-0.14, -0.085, z),
  },
  blades: [
    [[0, 0.24, 1, 0.009], [0, 0.55, 0.92, 0.007], [0, 0.86, 0.62, 0.001]], // prise d'air centrale
    [[0, 1, 0.28, 0.001], [0, 1, -0.1, 0.0072], [0, 0.88, -0.48, 0.001]], // canal du dessus
    ...bothSides<Blade>((s) => [
      [[s * 0.45, 0.2, 1, 0.006], [s * 0.56, 0.55, 0.82, 0.0085], [s * 0.6, 0.9, 0.35, 0.001]], // prises d'air latérales
      [[s * 0.62, 1, 0.25, 0.001], [s * 0.7, 0.95, -0.2, 0.0072], [s * 0.6, 0.7, -0.72, 0.0015]], // lames du dessus
      [[s * 0.88, 0.14, 0.66, 0.001], [s, 0.28, 0.2, 0.009], [s, 0.26, -0.12, 0.0075], [s * 0.96, 0.12, -0.36, 0.001]], // grande lame du flanc
      [[s, 0.02, -0.52, 0.001], [s * 0.86, 0.14, -0.74, 0.0072], [s * 0.6, 0.3, -0.92, 0.002]], // sortie basse arrière
    ]),
  ],
  panels: [
    { from: 'rear', poly: [[-0.012, 0.04], [0.012, 0.04], [0.027, 0.074], [-0.027, 0.074]] },
    { from: 'rear', poly: [[-0.018, 0.006], [0.018, 0.006], [0.028, 0.025], [-0.028, 0.025]] },
    { from: 'rear', poly: [[0.022, 0.033], [0.048, 0.038], [0.036, 0.068]] },
    { from: 'rear', poly: [[-0.048, 0.038], [-0.022, 0.033], [-0.036, 0.068]] },
  ],
  reach: { side: Infinity, rear: (y) => -0.128 + 0.3 * (y - 0.03) + 0.028 },
  ventDepth: 0.008,
  altLine: [
    [-0.14, 0.029],
    [-0.105, 0.029],
    [-0.06, 0.04],
    [0.0, 0.03],
    [0.05, 0.026],
  ],
  altFront: 0.05,
  regions: { shell: 'helmet', alt: 'helmetAlt', liner: 'helmetLiner' },
};

/** Une direction depuis le centre de la coque : `side` degrés à côté du dessus, `along` degrés vers l'avant. */
function toward(side: number, along: number): V3 {
  const a = (side * Math.PI) / 180;
  const u = (along * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(u), Math.cos(a) * Math.cos(u), Math.sin(u)];
}
const meridian = (side: number, from: number, to: number, n = 6): V3[] => Array.from({ length: n + 1 }, (_, i) => toward(side, from + ((to - from) * i) / n));

/**
 * Une fente le long d'un méridien de la coque : `side` degrés à droite ou à gauche du dessus, de `from` à `to` degrés
 * (positif vers l'avant), `half` de demi-largeur au plus large. Elle s'effile aux deux bouts, et se resserre là où les
 * méridiens se rejoignent, pour que la nervure voisine reste entière.
 */
function slot(side: number, from: number, to: number, half: number, wide: 'front' | 'rear' = 'front'): Blade {
  return meridian(side, from, to, 12).map((d, i, all) => {
    // En coin : une pointe à un bout, large près de l'autre. Les files voisines se tournent le dos, ponts en biais.
    const t = wide === 'front' ? i / (all.length - 1) : 1 - i / (all.length - 1);
    const taper = t < 0.72 ? 0.12 + 1.22 * t : 0.998 - 1.6 * (t - 0.72);
    const u = Math.asin(d[2]);
    return [...d, half * taper * Math.cos(u) ** 0.35];
  });
}

/**
 * Casque de grimpeur, comme ceux des étapes de montagne : de longues nervures fines d'avant en arrière, de grandes
 * fentes entre elles jusqu'à la mousse, des sorties d'air à l'arrière.
 */
export const CLIMB: HelmetDesign = {
  centre: [0, 0.042, -0.018],
  r: { x: 0.101, y: 0.103, front: 0.148, back: 0.136 },
  n: 2.2,
  taper: { rearWidth: 0.11, rearHeight: 0.2, frontWidth: 0.08, rearEnd: -0.135 },
  tail: { z: -0.126, slope: 0.3, round: 0.024 },
  rim: ROAD_RIM,
  foam: ROAD_FOAM,
  floor: AERO,
  band: 0.01,
  straight: true,
  triangles: 24000,
  grow: 0.002,
  struts: [34, -28].map((along) => Array.from({ length: 9 }, (_, i) => toward(-64 + 16 * i, along))),
  blades: [
    slot(0, 20, 66, 0.0131),
    slot(0, -36, 12, 0.0137, 'rear'),
    slot(0, -70, -45, 0.0103),
    ...bothSides<Blade>((s) => [
      // De part et d'autre du milieu, puis en descendant vers l'oreille : les ponts se décalent d'une file à l'autre.
      slot(s * 25, -2, 68, 0.0142, 'rear'),
      slot(s * 25, -66, -10, 0.0142, 'rear'),
      slot(s * 50, 24, 68, 0.0131),
      slot(s * 50, -30, 16, 0.0137),
      slot(s * 50, -68, -38, 0.0114),
      slot(s * 76, -10, 38, 0.0125, 'rear'),
    ]),
  ],
  // La grande sortie d'air triangulaire de chaque côté de la queue (z, y), et celles du pan arrière (x, y).
  panels: [
    { from: 'side', poly: [[-0.106, 0.038], [-0.044, 0.035], [-0.072, 0.072]] },
    { from: 'rear', poly: [[-0.009, 0.028], [0.009, 0.028], [0.013, 0.048], [-0.013, 0.048]] },
    ...bothSides<Panel>((s) => [{ from: 'rear', poly: [[s * 0.024, 0.03], [s * 0.052, 0.038], [s * 0.048, 0.05], [s * 0.026, 0.05]] }]),
  ],
  reach: { side: 0.035, rear: () => -0.09 },
  ventDepth: 0.02,
  // La seconde couleur file le long du bord, de la queue jusqu'au front.
  altLine: [
    [-0.14, 0.02],
    [-0.105, 0.024],
    [-0.05, 0.03],
    [0.0, 0.034],
    [0.05, 0.051],
    [0.11, 0.063],
  ],
  altFront: 0.13,
  regions: { shell: 'shell', alt: 'shellAlt', liner: 'liner' },
};
