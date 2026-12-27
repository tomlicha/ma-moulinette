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
  from: 'top' | 'side' | 'front' | 'rear';
  /** Contour courbe passant par les points (un point doublé y fait une pointe), au lieu de bords droits. */
  curved?: boolean;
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
  /**
   * Pan arrière : un plan incliné, à `z` (à la hauteur 0,03), arrondi sur `round`. `bulge` le bombe : de combien il
   * avance vers les côtés (`x`) et vers le haut et le bas (`y`), au carré de l'écart au milieu.
   */
  tail: { z: number; slope: number; round: number; bulge?: { x: number; y: number } };
  /** Force de l'ombre cuite (0,85 sinon). */
  shade?: number;
  /** Hauteur du bord selon z, d'avant en arrière, relevé autour de l'oreille. */
  rim: [number, number][];
  /** Hauteur de mousse qui dépasse sous la peinture, selon z. */
  foam: [number, number][];
  /** Arêtes en relief, d'un côté (l'autre est son miroir), en directions depuis le centre. */
  ridges?: { lines: V3[][]; height: number; width: number; fade: Sdf };
  /** Autre relief ajouté à la coque : de combien elle est soulevée en ce point. */
  relief?: Sdf;
  blades: Blade[];
  panels: Panel[];
  /** Jusqu'où les panneaux de chaque vue percent. */
  /**
   * Dépliage des contours « de dessus » : la position le long du casque, lue autour d'un axe transversal au lieu d'être
   * projetée à la verticale. Les fentes descendent ainsi jusqu'au front et jusqu'à la nuque.
   */
  wrap?: (y: number, z: number) => number;
  reach: { top: number; side: (y: number, z: number) => number; front: number; rear: (y: number) => number };
  /** Arrondi des arêtes des ouvertures (1,2 mm sinon). */
  soft?: number;
  /** Profondeur des ouvertures : leur fond, noir, est la mousse. */
  ventDepth: number;
  /** Ce qu'aucune ouverture n'entame : le volume sous les ouvertures de ce casque, où les cheveux sont tassés. */
  floor?: HelmetDesign;
  /** Largeur du bandeau plein au-dessus du bord, qu'aucun panneau n'entame. */
  band?: number;
  /** Traverses à l'intérieur, sous les fentes : des cordes de la coque, en retrait, qu'on voit par les ouvertures. */
  struts?: V3[][];
  /** Triangles visés pour la coque, si ceux d'un casque ordinaire ne suffisent pas à ses découpes. */
  triangles?: number;
  /** Sous cette hauteur (selon z) et en arrière de `altFront`, la seconde couleur. */
  altLine: [number, number][];
  altFront: number;
  /** Une bande de la seconde couleur, dessinée librement (le dessus d'un casque bicolore). */
  stripe?: (x: number, y: number, z: number) => boolean;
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

/** Courbe fermée lissée par les points donnés (Catmull-Rom). */
function closedCurve(ctrl: Point[]): Point[] {
  const n = ctrl.length;
  return ctrl.flatMap((b, i) => {
    const [a, c, d] = [ctrl[(i + n - 1) % n]!, ctrl[(i + 1) % n]!, ctrl[(i + 2) % n]!];
    if (b[0] === c[0] && b[1] === c[1]) return []; // une pointe : sinon la courbe y ferait une boucle
    return Array.from({ length: 6 }, (_, k): Point => {
      const t = k / 6;
      const at = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      return [at(0), at(1)];
    });
  });
}

/** Distance à un contour quelconque, creux compris (négative dedans). */
function inOutline(x: number, y: number, line: Point[]) {
  let inside = false;
  let d = Infinity;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [ax, ay] = line[j]!;
    const [bx, by] = line[i]!;
    if (by > y !== ay > y && x < ((ax - bx) * (y - by)) / (ay - by) + bx) inside = !inside;
    const l = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = l ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0;
    d = Math.min(d, (x - ax - t * (bx - ax)) ** 2 + (y - ay - t * (by - ay)) ** 2);
  }
  return inside ? -Math.sqrt(d) : Math.sqrt(d);
}

export function helmetShell(h: HelmetDesign): Helmet {
  const { centre: C, r: R, n: N, taper } = h;
  const { bulge } = h.tail;
  const tailZ = (x: number, y: number) => h.tail.z + h.tail.slope * (y - 0.03) + (bulge ? bulge.x * x * x + bulge.y * (y - 0.045) ** 2 : 0);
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
  const outlines = h.panels.map((p) => {
    const line = p.curved ? closedCurve(p.poly) : p.poly;
    const at = p.curved ? inOutline : inPolygon;
    return { from: p.from, curved: p.curved, at: (u: number, v: number) => at(u, v, line) };
  });
  const vents: Sdf = (x, y, z) => {
    let d = Infinity;
    for (const line of blades) for (let i = 1; i < line.length; i++) d = Math.min(d, capsule(x, y, z, line[i - 1]![0], line[i]![0], line[i - 1]![1], line[i]![1]));
    let cut = Infinity;
    for (const p of outlines) {
      // De combien le point sort de la portée de la vue qui perce (positif : elle ne l'atteint pas).
      const past = p.from === 'top' ? (h.wrap ? -1 : h.reach.top - y) : p.from === 'side' ? h.reach.side(y, z) - Math.abs(x) : p.from === 'front' ? h.reach.front - z : z - h.reach.rear(y);
      // Un contour courbe s'arrête en une paroi nette ; un bord droit, tout ou rien.
      if (past >= 0 && !p.curved) continue;
      if (past >= 0.006) continue;
      const d = p.from === 'top' ? p.at(h.wrap ? h.wrap(y, z) : z, x) : p.from === 'side' ? p.at(z, y) : p.at(x, y);
      cut = Math.min(cut, p.curved ? smax(d, past, 0.007) : d);
    }
    d = Math.min(d, h.band === undefined ? cut : Math.max(cut, rimCut(y, z) + h.band));
    return d;
  };

  const cover: Sdf = (x, y, z) => {
    let d = shell(x, y, z) - ridges(x, y, z) - (h.relief?.(x, y, z) ?? 0);
    d = smax(d, tailZ(x, y) - z, h.tail.round); // pan arrière, arrondi
    const out = smooth(-foam(z) - 0.0018, -foam(z) + 0.0018, rimCut(y, z));
    return smax(d + FOAM_STEP * out, rimCut(y, z), 0.004);
  };
  const base = h.floor && helmetShell(h.floor);
  const floor: Sdf = base ? (x, y, z) => base.cover(x, y, z) + h.floor!.ventDepth : () => Infinity;
  const far = (p: V3) => Math.hypot(p[0] - C[0], p[1] - C[1], p[2] - C[2]);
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
    const carved = smax(d, -Math.max(vents(x, y, z), -(d + h.ventDepth)), h.soft ?? 0.0012);
    return Math.min(carved, floor(x, y, z), struts(x, y, z));
  };

  const altLine = keys(h.altLine);
  /** Zone de couleur : ouvertures et mousse sombres, bas des flancs et de la queue de la seconde couleur. */
  const region: Sdf = (x, y, z) => {
    if (struts(x, y, z) < 0.0008 && cover(x, y, z) < -0.002) return REGION.shellCore;
    if (vents(x, y, z) < 0.0012 || rimCut(y, z) > -foam(z)) return REGION[h.regions.liner];
    return REGION[h.stripe?.(x, y, z) || (z < h.altFront && y < altLine(z)) ? h.regions.alt : h.regions.shell];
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
  reach: { top: Infinity, side: () => Infinity, front: Infinity, rear: (y) => -0.128 + 0.3 * (y - 0.03) + 0.028 },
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

/** Un point relevé sur la photo de dessus du casque de référence (l'avant en bas), en (z, x) du modèle. */
const fromTop = (px: number, py: number): Point => [-0.128 + ((py - 40) / 1155) * 0.256, ((px - 528) / 955) * 0.202];
/** Un point relevé sur sa photo de profil (l'avant à gauche), en (z, y), remonté vers l'avant : notre front s'arrête plus haut. */
const fromSide = (px: number, py: number): Point => {
  const z = 0.128 - (px - 60) * 0.000193;
  return [z, 0.145 - (py - 35) * 0.000193 + 0.022 * smooth(0, 0.11, z)];
};
/** Une nervure relevée de profil, en directions depuis le centre de la coque. */
const rib = (points: [number, number][]): V3[] =>
  points.map(([px, py]) => {
    const [z, y] = fromSide(px, py);
    const b = (y - 0.042) / 0.103;
    const c = (z + 0.018) / (z > -0.018 ? 0.148 : 0.136);
    return [Math.sqrt(Math.max(0.05, 1 - b * b - c * c)), b, c];
  });
/** Une nervure relevée de dos (x, y), en directions depuis le centre de la coque. */
const nape = (points: Point[]): V3[] =>
  points.map(([x, y]) => {
    const a = x / 0.09;
    const b = (y - 0.042) / 0.095;
    return [a * 0.89, b * 0.92, -Math.sqrt(Math.max(0.05, 1 - a * a - b * b))];
  });
const top = (side: 1 | -1, points: [number, number][]): Panel => ({ from: 'top', curved: true, poly: points.map(([px, py]) => fromTop(528 + side * (px - 528), py)) });
const rear = (side: 1 | -1, points: Point[]): Panel => ({ from: 'rear', curved: true, poly: points.map(([x, y]): Point => [side * x, y]) });
const profile = (points: [number, number][]): Panel => ({ from: 'side', curved: true, poly: points.map(([px, py]) => fromSide(px, py)) });

/**
 * La position d'un point sur la photo de dessus, d'après son angle autour d'un axe transversal : 80° vers l'avant
 * atteignent le bout avant des grandes fentes, 84° vers l'arrière leur bout arrière, à la barre de nuque.
 */
function climbWrap(y: number, z: number): number {
  const turn = (Math.atan2(z + 0.018, y - 0.042) * 180) / Math.PI;
  return turn > 0 ? -0.005 + (turn / 80) * 0.1 : -0.005 + (turn / 84) * 0.101;
}

/**
 * Casque de grimpeur, comme ceux des étapes de montagne : de fines nervures courbes qui se rejoignent à l'avant et à
 * l'arrière, de longues ouvertures en amande entre elles, traversées de barrettes. Les contours sont relevés sur les
 * photos d'un casque de montagne du peloton, de dessus et de profil.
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
  band: 0.008,
  // Les deux nervures du flanc, à arête vive, d'un bout à l'autre.
  ridges: {
    lines: [
      rib([[230, 320], [380, 210], [560, 140], [800, 128], [1040, 165], [1200, 225]]),
      rib([[220, 505], [380, 385], [560, 318], [760, 315], [960, 375], [1150, 470], [1270, 550]]),
      // De dos : la barre de nuque et le montant qui borde la fenêtre.
      nape([[0, 0.062], [0.018, 0.063], [0.038, 0.06]]),
      nape([[0.047, 0.066], [0.038, 0.048], [0.032, 0.022], [0.027, -0.008]]),
    ],
    height: 0.0032,
    width: 0.014,
    // Elles s'effacent vers le front et le haut de la queue, pas sur la nuque.
    fade: (_x, y, z) => smooth(0.115, 0.07, z) * Math.max(smooth(-0.125, -0.07, z), smooth(0.082, 0.064, y)),
  },
  triangles: 24000,
  // Des barrettes en chevron, deux par deux, comme les renforts des casques ouverts.
  struts: [26, 12].map((along) => Array.from({ length: 9 }, (_, i) => toward(-64 + 16 * i, along - Math.abs(-64 + 16 * i) * 0.3))),
  blades: [],
  panels: [
    // L'amande du milieu.
    top(1, [[506, 188], [528, 176], [550, 188], [562, 260], [586, 420], [592, 580], [580, 720], [556, 790], [528, 808], [500, 790], [476, 720], [464, 580], [470, 420], [494, 260]]),
    ...bothSides<Panel>((s) => [
      // Les grandes ouvertures de part et d'autre.
      top(s, [[428, 232], [420, 290], [386, 340], [360, 440], [350, 580], [358, 740], [382, 890], [436, 1045], [436, 1045], [372, 990], [304, 890], [264, 760], [250, 600], [262, 440], [300, 300], [344, 232], [386, 208], [420, 210]]),
    ]),
    // La prise d'air du front, sous l'amande du milieu.
    top(1, [[424, 916], [424, 916], [466, 892], [528, 880], [590, 892], [632, 916], [632, 916], [594, 978], [528, 1012], [462, 978]]),
    // De profil : la longue ouverture haute, les deux prises basses, la grande sortie arrière.
    profile([[175, 492], [175, 492], [270, 390], [400, 306], [550, 250], [730, 232], [930, 244], [930, 244], [810, 288], [630, 312], [505, 342], [390, 390], [285, 448]]),
    profile([[235, 590], [235, 590], [330, 525], [480, 468], [600, 444], [695, 440], [695, 440], [655, 505], [540, 562], [370, 594]]),
    profile([[808, 508], [808, 508], [858, 450], [980, 466], [1120, 540], [1225, 620], [1225, 620], [1040, 574], [880, 532]]),
    profile([[1032, 318], [1032, 318], [1120, 292], [1205, 330], [1265, 405], [1315, 490], [1315, 490], [1220, 455], [1140, 385]]),
    // Sous la barre de nuque, comme sur le casque de référence : une fenêtre à deux sorties séparées par une ailette,
    // puis de chaque côté une sortie en biais qui remonte vers le flanc (x, y).
    ...bothSides<Panel>((s) => [
      rear(s, [[0.006, 0.052], [0.006, 0.052], [0.019, 0.054], [0.033, 0.051], [0.033, 0.051], [0.028, 0.029], [0.023, 0.009], [0.023, 0.009], [0.014, 0.007], [0.005, 0.009], [0.005, 0.009], [0.0055, 0.029]]),
      rear(s, [[0.034, 0.009], [0.034, 0.009], [0.042, 0.023], [0.052, 0.036], [0.052, 0.036], [0.06, 0.038], [0.066, 0.032], [0.066, 0.032], [0.057, 0.019], [0.046, 0.007], [0.046, 0.007], [0.039, 0.006]]),
    ]),
  ],
  wrap: climbWrap,
  reach: { top: 0, side: (y, z) => 0.036 + 0.55 * smooth(-0.04, -0.085, z) * Math.max(0, y - 0.045), front: 0, rear: () => -0.075 },
  ventDepth: 0.02,
  soft: 0.003,
  altLine: [
    [-0.14, 0.01],
    [-0.105, 0.014],
    [-0.05, 0.024],
    [0.0, 0.032],
    [0.05, 0.05],
    [0.11, 0.062],
  ],
  altFront: 0.13,
  regions: { shell: 'shell', alt: 'shellAlt', liner: 'liner' },
};

/** Comme `keys`, en droites : un contour relevé par points y garde sa ligne, sans ondulation d'un point à l'autre. */
const straight = (list: [number, number][]) => (s: number) => {
  if (s <= list[0]![0]) return list[0]![1];
  for (let i = 1; i < list.length; i++) {
    const [s1, v1] = list[i]!;
    const [s0, v0] = list[i - 1]!;
    if (s <= s1) return v0 + ((v1 - v0) * (s - s0)) / (s1 - s0);
  }
  return list[list.length - 1]![1];
};
/** Hauteur du dessus de la coque au milieu, selon z : ce à quoi se rapporte la photo de profil du caréné. */
const fairingTop = straight([[-0.14, 0.1], [-0.128, 0.112], [-0.07, 0.137], [-0.018, 0.145], [0.04, 0.139], [0.09, 0.121], [0.12, 0.096], [0.149, 0.06]]);
const roadRim = straight(ROAD_RIM);
/** Sur la photo de profil du casque de référence (l'avant à droite), le dessus et le bord, en pixels selon px. */
const photoTop = straight([[195, 400], [300, 285], [500, 232], [700, 217], [900, 270], [1050, 380], [1175, 640]]);
const photoEdge = straight([[195, 560], [300, 650], [500, 720], [900, 725], [1050, 765], [1175, 740]]);
/**
 * Un point relevé sur cette photo, en (z, y) du modèle : la longueur telle quelle, la hauteur rapportée à ce qui
 * sépare le dessus de la coque de son bord (le nôtre remonte davantage au front).
 */
function fromFairing(px: number, py: number): Point {
  const z = 0.149 - (1175 - px) * 0.000295;
  const f = (py - photoTop(px)) / (photoEdge(px) - photoTop(px));
  return [z, fairingTop(z) - f * (fairingTop(z) - roadRim(z))];
}
/** Une arête relevée de profil, en directions depuis le centre de la coque. */
const crease = (points: [number, number][]): V3[] =>
  points.map(([px, py]) => {
    const [z, y] = fromFairing(px, py);
    const b = (y - 0.042) / 0.103;
    const c = (z + 0.018) / (z > -0.018 ? 0.149 : 0.14);
    return [Math.sqrt(Math.max(0.05, 1 - b * b - c * c)), b, c];
  });
const flank = (points: [number, number][]): Panel => ({ from: 'side', curved: true, poly: points.map(([px, py]) => fromFairing(px, py)) });

/** Demi-largeur de la bande du dessus, du front à la queue : ses bords suivent les deux arêtes du dessus. */
const stripeHalf = straight([[-0.13, 0.047], [-0.05, 0.043], [0.02, 0.037], [0.07, 0.029], [0.105, 0.021], [0.15, 0.016]]);

/**
 * Casque aéro caréné, celui des sprinteurs : un volume plein et lisse coupé net à l'arrière, une bande sur le dessus
 * entre deux arêtes, une prise d'air au front sous cette bande, une longue fente et une petite prise de chaque côté,
 * et sur le pan arrière une sortie fendue par une ailette. Les contours sont relevés sur les photos d'un casque de ce
 * genre, de profil, de face et de dos.
 */
export const FAIRING: HelmetDesign = {
  centre: [0, 0.042, -0.018],
  r: { x: 0.102, y: 0.103, front: 0.149, back: 0.14 },
  n: 2.25,
  taper: { rearWidth: 0.11, rearHeight: 0.2, frontWidth: 0.07, rearEnd: -0.135 },
  // Un pan presque plat, à peine bombé : tout à fait plat, il paraît creux.
  tail: { z: -0.128, slope: 0.3, round: 0.012, bulge: { x: 1, y: 1.3 } },
  // L'ombre des ouvertures, lissée sur les grands triangles du pan, y dessinait une cuvette.
  shade: 0.3,
  rim: ROAD_RIM,
  foam: ROAD_FOAM,
  floor: AERO,
  band: 0.007,
  // L'arête du flanc, qui part du haut de la grande fente vers la queue.
  ridges: {
    lines: [crease([[900, 372], [680, 335], [420, 300]])],
    height: 0.0028,
    width: 0.006,
    fade: (_x, _y, z) => smooth(-0.09, -0.04, z) * smooth(0.085, 0.05, z),
  },
  // La bande du dessus est en léger ressaut, à bords nets : là où la couleur change.
  relief: (x, y, z) => 0.0022 * smooth(stripeHalf(z) + 0.0025, stripeHalf(z) - 0.0005, Math.abs(x)) * smooth(0.075, 0.095, y + 0.4 * Math.max(0, z - 0.04)),
  triangles: 16000,
  blades: [],
  panels: [
    // La prise d'air du front, sous la langue de la bande : large en haut, étroite en bas (x, y).
    { from: 'front', curved: true, poly: [[-0.02, 0.105], [-0.02, 0.105], [0, 0.108], [0.02, 0.105], [0.02, 0.105], [0.015, 0.088], [0.009, 0.069], [0.009, 0.069], [0, 0.067], [-0.009, 0.069], [-0.009, 0.069], [-0.015, 0.088]] },
    // De profil : la longue fente qui descend vers le front, et la petite prise au-dessus du bord.
    flank([[870, 362], [870, 362], [968, 388], [1055, 450], [1122, 540], [1155, 650], [1155, 650], [1098, 574], [1028, 496], [948, 422]]),
    flank([[920, 658], [920, 658], [975, 632], [1035, 632], [1090, 652], [1090, 652], [1035, 668], [975, 670]]),
    // De dos : de chaque côté de l'ailette, la fenêtre haute, puis la sortie basse hors de la branche en V.
    ...bothSides<Panel>((s) => [
      rear(s, [[0.006, 0.083], [0.006, 0.083], [0.026, 0.082], [0.048, 0.074], [0.048, 0.074], [0.036, 0.048], [0.022, 0.022], [0.022, 0.022], [0.007, 0.018], [0.007, 0.018], [0.0062, 0.05]]),
      rear(s, [[0.062, 0.056], [0.062, 0.056], [0.061, 0.032], [0.056, 0.012], [0.056, 0.012], [0.042, 0.008], [0.031, 0.007], [0.031, 0.007], [0.045, 0.028]]),
    ]),
  ],
  reach: { top: 0, side: () => 0.03, front: 0.06, rear: (y) => -0.128 + 0.3 * (y - 0.03) + 0.034 },
  ventDepth: 0.018,
  soft: 0.0024,
  altLine: [[0, -1]],
  altFront: -1,
  stripe: (x, y, z) => Math.abs(x) < stripeHalf(z) && (z > 0.06 || y > 0.086),
  regions: { shell: 'shell', alt: 'shellAlt', liner: 'liner' },
};
