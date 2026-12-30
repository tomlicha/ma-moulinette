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
  /** Boîte de maillage (repère de la tête), si la coque sort de celle d'un casque ordinaire. */
  box?: [V3, V3];
  /**
   * La visière : le bas de la coque sous `top`, à la couleur des verres ; un sillon en suit le bord haut.
   */
  visor?: {
    top: [number, number][];
    bottom: [number, number][];
    /** Visière droite : où commence l'arc de la coque, à l'arrière. */
    from?: number;
    /** Visière coupée en biais : son bord arrière (z selon y), au lieu d'une pointe au coin de la coque. */
    back?: [number, number][];
    /** Avec `back` : la part de la profondeur de son bord haut que garde son bord bas (moins de 1 : il recule vers le menton). */
    lean?: number;
  };
  /** Les attaches noires de l'écran, posées sur chaque flanc à la hauteur `y`, de `from` à `to` (z). */
  tabs?: { y: number; from: number; to: number; radius: number }[];
  /** Ce qui est noir sur la coque : cache-oreille, fond de la queue. */
  dark?: (x: number, y: number, z: number) => boolean;
  /** Une bande de la seconde couleur au sommet : sa demi-largeur (m) selon z. */
  stripe?: [number, number][];
  /**
   * Une coque tracée d'après ses silhouettes, à la place de l'œuf : selon z, la hauteur de la plus grande largeur
   * (`waist`), la hauteur au-dessus d'elle (`up`) et la demi-largeur (`half`) ; les sections sont rondes. `caps` :
   * la longueur sur laquelle se ferment l'avant et la queue, pour une coque dont le profil donne lui-même les bouts.
   */
  loft?: { waist: [number, number][]; up: [number, number][]; half: [number, number][]; caps?: [front: number, tail: number] };
  /** Pan arrière : un plan incliné, à `z` (à la hauteur 0,03), arrondi sur `round`. */
  tail: { z: number; slope: number; round: number };
  /** Hauteur du bord selon z, d'avant en arrière, relevé autour de l'oreille. */
  rim: [number, number][];
  /** Un bord d'un seul jet (spline), et non par paliers adoucis. */
  smoothRim?: boolean;
  /** Des aplats peints, par-dessus la couleur de la coque : la zone au point, ou rien. */
  decal?: (y: number, z: number) => RegionName | undefined;
  /** Hauteur de mousse qui dépasse sous la peinture, selon z. */
  foam: [number, number][];
  /** Arêtes en relief, d'un côté (l'autre est son miroir), en directions depuis le centre. */
  ridges?: { lines: V3[][]; height: number; width: number; fade: Sdf };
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
  box?: [V3, V3];
  /** La grande visière : une pièce à part, mince comme un verre de lunettes. */
  visor?: Patch;
  /** Des piqûres et des rivets, posés sur la coque. */
  stitches?: Patch;
}

/** Profondeur et demi-épaisseur des traverses intérieures. */
const STRUT_UNDER = 0.0065;
const STRUT_R = 0.0019;
/** Retrait de la mousse sous la peinture. */
const FOAM_STEP = 0.0028;

/** Courbe lissée par les points donnés (Catmull-Rom). */
export function smoothLine(ctrl: V3[]): V3[] {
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
  const tailZ = (y: number) => h.tail.z + h.tail.slope * (y - 0.03);
  const egg: Sdf = (x, y, z) => {
    const rear = smooth(-0.01, taper.rearEnd, z); // 0 jusqu'aux oreilles, 1 au bout de la queue
    const width = R.x * (1 - taper.rearWidth * rear) * (1 - taper.frontWidth * smooth(0.04, 0.13, z));
    const height = R.y * (1 - taper.rearHeight * rear);
    const lz = z - C[2];
    const a = Math.abs((x - C[0]) / width);
    const b = Math.abs((y - C[1]) / height);
    const c = Math.abs(lz / (lz > 0 ? R.front : R.back));
    return (Math.pow(Math.pow(a, N) + Math.pow(b, N) + Math.pow(c, N), 1 / N) - 1) * R.x;
  };
  const shell = h.loft ? lofted(h.loft, N) : egg;
  // Une coque tracée veut un bord sans ondulation : la spline, et non les paliers adoucis.
  const rim = h.loft || h.smoothRim ? curve(h.rim) : keys(h.rim);
  const visorTop = h.visor && curve(h.visor.top);
  const visorBack = h.visor?.back && curve(h.visor.back);
  const stripe = h.stripe && curve(h.stripe);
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
    let d = shell(x, y, z) - ridges(x, y, z);
    d = smax(d, tailZ(y) - z, h.tail.round); // pan arrière, arrondi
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
  /** Les attaches : de courts bâtonnets au ras de la coque qu'aurait l'écran, donc saillants sur lui. */
  const tabLines = (h.tabs ?? []).map((t) => {
    const at = (z: number): V3 => {
      let lo = 0;
      let hi = 0.3;
      for (let i = 0; i < 30; i++) {
        const x = (lo + hi) / 2;
        if (cover(x, t.y, z) < 0) lo = x;
        else hi = x;
      }
      return [lo - 0.0015, t.y, z];
    };
    return { line: [at(t.from), at(t.to)], radius: t.radius };
  });
  const tabs: Sdf = (x, y, z) => {
    let d = Infinity;
    for (const t of tabLines) d = Math.min(d, toPolyline([Math.abs(x), y, z], t.line) - t.radius);
    return d;
  };
  const solid: Sdf = (x, y, z) => {
    const d = cover(x, y, z);
    const carved = smax(d, -Math.max(vents(x, y, z), -(d + h.ventDepth)), h.soft ?? 0.0012);
    const whole = Math.min(carved, floor(x, y, z), struts(x, y, z));
    // Sous la visière, la coque s'arrête à son arc : il ne reste devant le visage que la visière elle-même.
    if (visorTop && visorBack) return Math.min(smax(whole, Math.min(visorTop(z) - y, z - visorBack(y)), 0.0015), tabs(x, y, z));
    return visorTop && z > h.visor!.from! ? smax(whole, visorTop(z) - y, 0.0015) : whole;
  };

  const altLine = keys(h.altLine);
  /** Zone de couleur : ouvertures et mousse sombres, bas des flancs et de la queue de la seconde couleur. */
  const region: Sdf = (x, y, z) => {
    if (tabs(x, y, z) < 0.0008) return REGION[h.regions.liner];
    if (struts(x, y, z) < 0.0008 && cover(x, y, z) < -0.002) return REGION.shellCore;
    // Le joint sombre qui sépare la visière de la coque, et le dessous de celle-ci.
    if (visorTop && z > (visorBack ? visorBack(y) - VISOR_JOINT : h.visor!.from!) && y < visorTop(z) + VISOR_JOINT) return REGION[h.regions.liner];
    if (h.dark?.(x, y, z)) return REGION[h.regions.liner];
    if (vents(x, y, z) < 0.0012 || rimCut(y, z) > -foam(z)) return REGION[h.regions.liner];
    if (stripe && y > 0.04 && z < h.stripe!.at(-1)![0] && Math.abs(x) < stripe(z)) return REGION[h.regions.alt];
    return REGION[h.decal?.(y, z) ?? (z < h.altFront && y < altLine(z) ? h.regions.alt : h.regions.shell)];
  };
  let visor: Patch | undefined;
  if (visorTop && visorBack) {
    visor = visorPatch(shell, visorTop, curve(h.visor!.bottom), { back: visorBack, lean: h.visor!.lean ?? 1 });
  } else if (visorTop) {
    // À l'arrière, son bas remonte tout droit dans le prolongement du bord de la coque : elle finit en pointe au coin,
    // où l'arc de la coque rejoint ce bord.
    const edge = (z: number) => rimCut(0, z); // la hauteur du bord de la coque
    let end = h.visor!.from;
    while (end < 0 && visorTop(end) - edge(end) < 0.0004) end += 0.0005;
    const slope = (edge(end + 0.002) - edge(end - 0.002)) / 0.004;
    const line = curve(h.visor!.bottom);
    const bottom = (z: number) => (z < 0 ? Math.max(line(z), edge(end) + slope * (z - end)) : line(z));
    visor = visorPatch(shell, visorTop, bottom, { end });
  }
  return { solid, cover, vents, region, rimCut, triangles: h.triangles, box: h.box, visor };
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

/** Le reflet d'une visière miroir : plus jaune et clair vers le haut, sombre vers le bas, barré d'un trait de ciel. */
function mirror(y: number, z: number): V3 {
  const t = smooth(-0.06, 0.03, y);
  const streak = 0.4 * Math.exp(-(((y - 0.004 - 0.4 * (z - 0.09)) / 0.016) ** 2));
  return [-0.06 + 0.14 * t + streak, -0.2 + 0.65 * t + streak, -0.2 + 0.2 * t + streak];
}

/** Hauteur du joint au-dessus de la visière. */
const VISOR_JOINT = 0.0026;
/** La visière : son épaisseur (celle d'un verre de lunettes), son retrait sous la peau de la coque et ce qui s'en loge sous le bord. */
const VISOR_T = 0.002;
const VISOR_INSET = 0.003;
const VISOR_FLUSH = 0.0003;
const VISOR_TUCK = 0.004;

/** Une pièce en feuille : la face de devant puis la face de derrière, sommet pour sommet, dans le repère de la tête. */
export interface Patch {
  region: number;
  points: V3[];
  normals: V3[];
  paint: V3[];
  tris: number[];
}

/**
 * La visière : une feuille enroulée autour de la tête et droite de haut en bas, tendue du bord de la coque (`top(z)`) à
 * `bottom(z)`. Elle s'effile jusqu'à la pointe où les deux se rejoignent, derrière les oreilles (`end`), ou bien finit
 * sur le bord en biais `back(y)`. Grille (u, t) : u en travers, d'un bout à l'autre par le front ; t du bas vers le haut.
 */
function visorPatch(shell: Sdf, top: (z: number) => number, bottom: (z: number) => number, rear: { end: number } | { back: (y: number) => number; lean: number }): Patch {
  const ZC = 0.02; // l'axe vertical d'où part la visière
  /** Le point de la coque à l'azimut `phi` (0 devant) et à la hauteur `height(z)` : elle dépend de z, on itère. */
  const onEdge = (phi: number, height: (z: number) => number): V3 => {
    let z = ZC + 0.1 * Math.cos(phi);
    let p: V3 = [0, 0, z];
    for (let k = 0; k < 8; k++) {
      const y = height(z);
      let lo = 0;
      let hi = 0.3;
      for (let i = 0; i < 30; i++) {
        const r = (lo + hi) / 2;
        if (shell(r * Math.sin(phi), y, ZC + r * Math.cos(phi)) < 0) lo = r;
        else hi = r;
      }
      p = [lo * Math.sin(phi), y, ZC + lo * Math.cos(phi)];
      z = p[2];
    }
    return p;
  };
  /** Le bas de la colonne : sur la coque, ou reculé de `lean` sous son bord haut, aussi large que la coque à cette hauteur. */
  const foot = (phi: number, b: V3): V3 => {
    if (!('back' in rear)) return onEdge(phi, bottom);
    const z = ZC + (b[2] - ZC) * rear.lean;
    return [onEdge(phi, () => bottom(z))[0], bottom(z), z];
  };
  /** Hauteur relative `t` : sur la droite qui joint le bas au bord de la coque, prolongée dessous celui-ci. */
  const at = (phi: number, t: number): V3 => {
    const b = onEdge(phi, top);
    const a = foot(phi, b);
    const k = t * (1 + VISOR_TUCK / Math.max(VISOR_TUCK, b[1] - a[1]));
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  };
  /** Le plus grand azimut où la rangée `t` est encore devant le bord arrière. */
  const reachOf = (ahead: (phi: number) => boolean, from: number) => {
    let lo = from;
    let hi = Math.PI * 0.95;
    for (let i = 0; i < 20; i++) {
      const phi = (lo + hi) / 2;
      if (ahead(phi)) lo = phi;
      else hi = phi;
    }
    return lo;
  };
  const NU = 72;
  const NT = 10;
  // Le bord droit s'arrête au même azimut sur toute sa hauteur ; le bord en biais, rangée par rangée.
  const reaches = Array.from({ length: NT + 1 }, (_, j) =>
    'back' in rear
      ? reachOf((phi) => ((p) => p[2] > rear.back(p[1]))(at(phi, j / NT)), Math.PI / 6)
      : reachOf((phi) => onEdge(phi, top)[2] > rear.end, Math.PI / 2),
  );
  const surface = Array.from({ length: (NU + 1) * (NT + 1) }, (_, k) => at(reaches[k % (NT + 1)]! * (-1 + (2 * Math.floor(k / (NT + 1))) / NU), (k % (NT + 1)) / NT));
  // Les normales sont celles de la feuille elle-même : celles de la coque la feraient paraître bombée.
  const out = surface.map((_, k): V3 => {
    const [i, j] = [Math.floor(k / (NT + 1)), k % (NT + 1)];
    const across = (di: number) => surface[Math.min(NU, Math.max(0, i + di)) * (NT + 1) + j]!;
    const u = across(1).map((v, c) => v - across(-1)[c]!);
    const v = surface[i * (NT + 1) + NT]!.map((w, c) => w - surface[i * (NT + 1)]![c]!);
    const n: V3 = [v[1]! * u[2]! - v[2]! * u[1]!, v[2]! * u[0]! - v[0]! * u[2]!, v[0]! * u[1]! - v[1]! * u[0]!];
    const l = Math.hypot(...n) || 1;
    const outward = n[0] * surface[k]![0] + n[2] * (surface[k]![2] - ZC) < 0 ? -l : l;
    return [n[0] / outward, n[1] / outward, n[2] / outward];
  });
  // Vers la pointe, le retrait s'efface : la visière y affleure la coque, sans marche au coin.
  const inset = surface.map((_, k) => {
    if ('back' in rear) return VISOR_INSET;
    const column = k - (k % (NT + 1));
    const tall = smooth(0.004, 0.022, surface[column + NT]![1] - surface[column]![1]);
    return VISOR_FLUSH + (VISOR_INSET - VISOR_FLUSH) * tall;
  });
  const face = (under: number) => surface.map((p, k): V3 => [0, 1, 2].map((c) => p[c]! - (inset[k]! + under) * out[k]![c]!) as V3);
  const points = [...face(0), ...face(VISOR_T)];
  const normals = [...out, ...out.map(([x, y, z]): V3 => [-x, -y, -z])];
  const tris: number[] = [];
  /** Un triangle tourné du côté de `want`. */
  const tri = (a: number, b: number, c: number, want: V3) => {
    const [pa, pb, pc] = [points[a]!, points[b]!, points[c]!];
    const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const v = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
    const n = (u[1]! * v[2]! - u[2]! * v[1]!) * want[0] + (u[2]! * v[0]! - u[0]! * v[2]!) * want[1] + (u[0]! * v[1]! - u[1]! * v[0]!) * want[2];
    tris.push(...(n >= 0 ? [a, b, c] : [a, c, b]));
  };
  const index = (i: number, j: number) => i * (NT + 1) + j;
  const half = surface.length;
  for (const side of [0, half])
    for (let i = 0; i < NU; i++)
      for (let j = 0; j < NT; j++) {
        const [a, b, c, d] = [side + index(i, j), side + index(i + 1, j), side + index(i + 1, j + 1), side + index(i, j + 1)];
        tri(a, b, c, normals[a]!);
        tri(a, c, d, normals[a]!);
      }
  // La tranche, tout autour : le bas, un bout, le haut, l'autre bout.
  const ring = [
    ...Array.from({ length: NU }, (_, i) => index(i, 0)),
    ...Array.from({ length: NT }, (_, j) => index(NU, j)),
    ...Array.from({ length: NU }, (_, i) => index(NU - i, NT)),
    ...Array.from({ length: NT }, (_, j) => index(0, NT - j)),
  ];
  const middle = surface[index(NU / 2, NT / 2)]!;
  for (let k = 0; k < ring.length; k++) {
    const [a, b] = [ring[k]!, ring[(k + 1) % ring.length]!];
    const want: V3 = [surface[a]![0] - middle[0], surface[a]![1] - middle[1], surface[a]![2] - middle[2]];
    tri(a, b, half + b, want);
    tri(a, half + b, half + a, want);
  }
  return { region: REGION.visor, points, normals, paint: points.map(([, y, z]) => mirror(y, z)), tris };
}

/** La spline cubique naturelle par des points (abscisses croissantes) : courbure continue, plate au-delà. */
export function curve(points: [number, number][]): (x: number) => number {
  const n = points.length;
  const h = points.slice(1).map(([x], i) => x - points[i]![0]);
  const slope = points.slice(1).map(([, y], i) => (y - points[i]![1]) / h[i]!);
  // Dérivées secondes aux points, nulles aux deux bouts : le système tridiagonal de la spline.
  const diagonal = points.map((_, i) => (i === 0 || i === n - 1 ? 1 : 2 * (h[i - 1]! + h[i]!)));
  const right = points.map((_, i) => (i === 0 || i === n - 1 ? 0 : 6 * (slope[i]! - slope[i - 1]!)));
  for (let i = 2; i < n - 1; i++) {
    const k = h[i - 1]! / diagonal[i - 1]!;
    diagonal[i]! -= k * h[i - 1]!;
    right[i]! -= k * right[i - 1]!;
  }
  const bend = new Array<number>(n).fill(0);
  for (let i = n - 2; i > 0; i--) bend[i] = (right[i]! - (i < n - 2 ? h[i]! * bend[i + 1]! : 0)) / diagonal[i]!;
  return (x) => {
    if (x <= points[0]![0]) return points[0]![1];
    if (x >= points[n - 1]![0]) return points[n - 1]![1];
    let i = 0;
    while (x > points[i + 1]![0]) i++;
    const a = (points[i + 1]![0] - x) / h[i]!;
    const b = 1 - a;
    return a * points[i]![1] + b * points[i + 1]![1] + (((a * a * a - a) * bend[i]! + (b * b * b - b) * bend[i + 1]!) * h[i]! * h[i]!) / 6;
  };
}

/** Longueur des calottes qui ferment une coque tracée : ronde devant, courte au bout de la queue. */
const CAP_FRONT = 0.045;
const CAP_TAIL = 0.022;
/** De combien une coque tracée s'évase sous sa taille. */
const FLARE = 0.11;

/** La coque d'après ses silhouettes, de son premier point au dernier : des sections rondes, et deux bouts en calotte. */
function lofted(loft: NonNullable<HelmetDesign['loft']>, n: number): Sdf {
  const waist = curve(loft.waist);
  const up = curve(loft.up);
  const half = curve(loft.half);
  const [back, front] = [loft.half[0]![0], loft.half.at(-1)![0]];
  const [capFront, capTail] = loft.caps ?? [CAP_FRONT, CAP_TAIL];
  /** Demi-largeur et hauteur d'une section. */
  const section = (z: number) => ({ w: Math.max(0.004, half(z)), hu: Math.max(0.004, up(z)) });
  /** Moins un : négatif dans la coque. */
  const level = (x: number, y: number, z: number) => {
    const { w, hu } = section(z);
    const y0 = waist(z);
    // Sous la taille, les flancs descendent presque droit jusqu'au bord, qui les coupe.
    const height = hu + 0.05 * smooth(0, 0.07, y0 - y);
    const cap = Math.max(0, 1 - (front - z) / capFront, 1 - (z - back) / capTail);
    // Vu de face, une cloche : les flancs s'évasent un peu vers le bas.
    const flare = 1 + FLARE * smooth(-0.02, 0.07, y0 - y);
    return Math.pow(Math.pow(Math.abs(x) / (w * flare), n) + Math.pow(Math.abs(y - y0) / height, n) + Math.pow(cap, n), 1 / n) - 1;
  };
  const E = 0.0004;
  return (x, y, z) => {
    // Ramené à une distance par la pente mesurée : sans quoi le maillage troue les bouts, où le profil tombe à pic.
    const f = level(x, y, z);
    const slope = Math.hypot(level(x + E, y, z) - level(x - E, y, z), level(x, y + E, z) - level(x, y - E, z), level(x, y, z + E) - level(x, y, z - E)) / (2 * E);
    // Au cœur d'une section la pente s'annule : la distance ne dépasse jamais sa demi-mesure.
    const { w, hu } = section(z);
    return Math.max(-Math.min(w, hu), Math.min(0.025, f / Math.max(slope, 1e-3)));
  };
}

/**
 * Casque de contre-la-montre : en goutte d'eau. Arrondi et haut devant, le plus large aux oreilles, puis le dessus
 * descend presque droit jusqu'à une queue mince, qui finit en pointe à leur hauteur. La grande visière prend tout le bas,
 * des yeux jusque derrière les oreilles, d'un bord bas continu. Une fente en croissant devant, deux longues sur les flancs, deux à l'arrière.
 */
export const CHRONO: HelmetDesign = {
  centre: [0, 0.042, -0.012],
  r: { x: 0.11, y: 0.11, front: 0.165, back: 0.2 },
  n: 2.2,
  taper: { rearWidth: 0, rearHeight: 0, frontWidth: 0, rearEnd: -0.16 },
  loft: {
    waist: [[-0.224, 0.012], [-0.17, 0.013], [-0.12, 0.015], [-0.07, 0.019], [-0.02, 0.022], [0.05, 0.022], [0.11, 0.018], [0.155, 0.012]],
    up: [[-0.224, 0.014], [-0.17, 0.052], [-0.12, 0.083], [-0.07, 0.104], [-0.02, 0.116], [0.03, 0.117], [0.08, 0.102], [0.12, 0.072], [0.155, 0.03]],
    half: [[-0.224, 0.019], [-0.19, 0.036], [-0.14, 0.061], [-0.09, 0.083], [-0.03, 0.096], [0.02, 0.096], [0.08, 0.085], [0.12, 0.065], [0.155, 0.04]],
  },
  box: [[-0.14, -0.1, -0.245], [0.14, 0.19, 0.175]],
  tail: { z: -0.3, slope: 0, round: 0.01 },
  rim: [[-0.225, 0.003], [-0.17, -0.017], [-0.11, -0.04], [-0.06, -0.056], [0, -0.066], [0.05, -0.068], [0.1, -0.058], [0.13, -0.044], [0.165, -0.03]],
  foam: [[-0.2, 0.0012], [0.17, 0.0012]],
  floor: AERO,
  triangles: 22000,
  blades: [
    [[-0.38, 0.46, 0.84, 0.0012], [-0.2, 0.54, 0.84, 0.005], [0, 0.57, 0.83, 0.0042], [0.2, 0.54, 0.84, 0.005], [0.38, 0.46, 0.84, 0.0012]],
    // Deux fentes fines de chaque côté : sur les flancs en plongeant vers l'avant, et à l'arrière.
    [[0.64, 0.64, -0.04, 0.0026], [0.71, 0.53, 0.2, 0.0072], [0.72, 0.39, 0.44, 0.0026]],
    [[-0.64, 0.64, -0.04, 0.0026], [-0.71, 0.53, 0.2, 0.0072], [-0.72, 0.39, 0.44, 0.0026]],
    [[0.24, 0.8, -0.16, 0.001], [0.32, 0.72, -0.26, 0.005], [0.38, 0.6, -0.34, 0.001]],
    [[-0.24, 0.8, -0.16, 0.001], [-0.32, 0.72, -0.26, 0.005], [-0.38, 0.6, -0.34, 0.001]],
  ],
  panels: [],
  reach: { top: 0, side: () => 0, front: 0, rear: () => 0 },
  ventDepth: 0.008,
  altLine: [[0, -1]],
  altFront: -1,
  stripe: [[-0.21, 0.004], [-0.1, 0.009], [0, 0.013], [0.125, 0.016]],
  visor: { from: -0.115, top: [[-0.115, -0.054], [-0.08, -0.027], [-0.04, -0.003], [0, 0.013], [0.05, 0.022], [0.11, 0.027], [0.165, 0.029]], bottom: [[-0.105, -0.052], [0.165, -0.039]] },
  regions: { shell: 'shell', alt: 'shellAlt', liner: 'liner' },
};

// Le chrono à écran suit point par point le croquis validé par Tom, à l'échelle de la tête : (z, y) de profil,
// dans le repère de la tête (le croquis, superposé à la tête rendue, divisé par `HEAD_SCALE`).
/** Sous le bord de la coque, entre l'écran et la queue : le cache-oreille noir. */
const EAR_COVER: Point[] = [[0.0701, 0.0383], [0.0533, 0.0336], [0.0271, 0.0187], [0.0103, 0.0093], [-0.0047, 0], [-0.0112, -0.0047], [-0.0215, -0.015], [-0.0308, -0.0262], [-0.0393, -0.0383], [-0.0477, -0.0495], [-0.0514, -0.0935], [0.0701, -0.0935]];
/** Le noir du fond de la queue, qui déborde en liseré sur le profil. */
const TAIL_BACK: Point[] = [[-0.1336, 0.0505], [-0.1318, 0.0215], [-0.1318, -0.0056], [-0.1341, -0.029], [-0.1374, -0.0505], [-0.1374, -0.0841], [-0.2056, -0.0841], [-0.2056, 0.0505]];

/**
 * Casque de contre-la-montre à grand écran : un dôme rond, une queue qui descend derrière la nuque, un écran droit du
 * front jusque sous le nez, coupé en biais devant l'oreille, un cache-oreille et le fond de la queue noirs, trois
 * petites fentes au-dessus du front.
 */
export const SCREEN: HelmetDesign = {
  centre: [0, 0.042, -0.012],
  r: { x: 0.11, y: 0.11, front: 0.165, back: 0.16 },
  n: 2.15,
  taper: { rearWidth: 0, rearHeight: 0, frontWidth: 0, rearEnd: -0.16 },
  // La ligne du dessus est celle du croquis : waist + up.
  loft: {
    waist: [[-0.1561, -0.0561], [-0.14, -0.038], [-0.11, -0.014], [-0.065, 0.008], [0, 0.022], [0.065, 0.028], [0.17, 0.04]],
    up: [[-0.1561, 0.0093], [-0.1542, 0.028], [-0.15, 0.0515], [-0.143, 0.0699], [-0.133, 0.0831], [-0.12, 0.0956], [-0.105, 0.1061], [-0.088, 0.1141], [-0.07, 0.1205], [-0.05, 0.1266], [-0.028, 0.1318], [-0.005, 0.1351], [0.02, 0.1357], [0.045, 0.1323], [0.07, 0.1246], [0.095, 0.1116], [0.118, 0.093], [0.137, 0.0713], [0.151, 0.0503], [0.161, 0.03], [0.168, 0.0093]],
    half: [[-0.1561, 0.0542], [-0.143, 0.0692], [-0.1168, 0.086], [-0.0841, 0.0991], [-0.0467, 0.1065], [0, 0.1093], [0.0374, 0.1075], [0.0748, 0.0991], [0.1121, 0.0888], [0.1402, 0.0776], [0.1701, 0.053]],
    caps: [0.0112, 0.0093],
  },
  box: [[-0.1308, -0.0935, -0.1729], [0.1308, 0.1776, 0.1869]],
  tail: { z: -0.3, slope: 0, round: 0.01 },
  // Le bas de la coque et du cache-oreille (le bourrelet devant l'oreille que `rimCut` ajoute est retranché).
  rim: [[-0.1869, -0.0542], [-0.1561, -0.0533], [-0.1215, -0.0467], [-0.0841, -0.0467], [-0.0477, -0.0505], [-0.0271, -0.0561], [-0.0056, -0.065], [0.0168, -0.0701], [0.0467, -0.0686], [0.1869, -0.0686]],
  foam: [[-0.2, 0.0012], [0.2, 0.0012]],
  floor: AERO,
  triangles: 22000,
  blades: [
    [[-0.23, 1, 0.67, 0.0012], [0, 1.01, 0.68, 0.0042], [0.23, 1, 0.67, 0.0012]],
    [[0.44, 0.87, 0.74, 0.0016], [0.5, 0.66, 0.92, 0.0045]],
    [[-0.44, 0.87, 0.74, 0.0016], [-0.5, 0.66, 0.92, 0.0045]],
    // La bouche d'évacuation en sourire, au bas du fond de la queue.
    [[-0.36, -0.45, -0.82, 0.003], [-0.18, -0.6, -0.88, 0.007], [0, -0.65, -0.9, 0.008], [0.18, -0.6, -0.88, 0.007], [0.36, -0.45, -0.82, 0.003]],
  ],
  panels: [],
  reach: { top: 0, side: () => 0, front: 0, rear: () => 0 },
  ventDepth: 0.008,
  altLine: [[0, -1]],
  altFront: -1,
  visor: {
    top: [[-0.0112, -0.0047], [0.0103, 0.0093], [0.0271, 0.0187], [0.0533, 0.0336], [0.0776, 0.0402], [0.1065, 0.0449], [0.1374, 0.0478], [0.1682, 0.0481]],
    bottom: [[0.0168, -0.0664], [0.0477, -0.0677], [0.0692, -0.0666], [0.1019, -0.0624], [0.1224, -0.0586], [0.1308, -0.0542], [0.1374, -0.0477]],
    back: [[-0.0664, 0.0168], [-0.0411, 0.0215], [-0.0159, 0.0299], [0.0093, 0.0402], [0.0336, 0.0533]],
    lean: 0.8,
  },
  tabs: [{ y: 0.0388, from: 0.1085, to: 0.1215, radius: 0.0035 }, { y: 0.028, from: 0.0628, to: 0.0636, radius: 0.003 }],
  dark: (x, y, z) => (Math.abs(x) > 0.047 && inOutline(z, y, EAR_COVER) < 0) || inOutline(z, y, TAIL_BACK) < 0,
  regions: { shell: 'shell', alt: 'shellAlt', liner: 'liner' },
};

// La coque des années 80-90 suit elle aussi le croquis validé : (u, v) du dessin, à l'échelle de la tête.
const sketched = (u: number, v: number): Point => [(u * 0.0014083 - 0.24288) / 1.07, (0.27544 - v * 0.0014083) / 1.07];

const RETRO_SHELL = { centre: [0, 0.062, 0.006] as V3, r: { x: 0.106, y: 0.104, front: 0.121, back: 0.121 }, n: 2.05 };

/** La direction, depuis le centre de la coque, du point de son flanc (d'un côté `s`) vu de profil en (z, y). */
function flank(s: 1 | -1, z: number, y: number): V3 {
  const { centre: C, r: R, n: N } = RETRO_SHELL;
  const b = (y - C[1]) / R.y;
  const c = (z - C[2]) / R.front;
  return [s * Math.pow(Math.max(0.02, 1 - Math.abs(b) ** N - Math.abs(c) ** N), 1 / N), b, c];
}

/** La largeur d'un trou ovale le long de son grand axe : quelques points suffisent à un contour sans facettes. */
const OVAL = [-1, -0.8, -0.45, 0, 0.45, 0.8, 1].map((t) => [t, 0.0062 + 0.0038 * Math.sqrt(1 - t * t)] as const);

/** Un trou ovale : son milieu, son inclinaison et sa demi-longueur sur le croquis. */
function oval(s: 1 | -1, u: number, v: number, degrees: number, half: number): Blade {
  const a = (degrees * Math.PI) / 180;
  return OVAL.map(([t, radius]) => {
    const [z, y] = sketched(u + t * (half - 5) * Math.cos(a), v + t * (half - 5) * Math.sin(a));
    return [...flank(s, z, y), radius] as Blade[number];
  });
}

/** Un trou ovale de la rangée du milieu, entre deux angles (degrés depuis le dessus, vers l'avant). */
const crown = (from: number, to: number): Blade => OVAL.map(([t, radius]) => [...toward(0, (from + to) / 2 + (t * (to - from)) / 2), radius] as Blade[number]);

/** Un trou ovale de la nuque, presque debout, d'un côté. */
const nuque = (s: 1 | -1): Blade => OVAL.map(([t, radius]) => [s * (0.3 + 0.02 * t), 0.36 + 0.13 * t, -0.88 + 0.05 * t, radius] as Blade[number]);

/** Les deux aplats fluo du croquis, de l'arrière à l'avant. */
const PINK: Point[] = ([[86, 160], [156, 120], [170, 142], [206, 108], [244, 132], [290, 132], [290, 170], [230, 168], [192, 180], [156, 168], [132, 192], [110, 206], [82, 202]] as Point[]).map(([u, v]) => sketched(u, v));
const YELLOW: Point[] = ([[86, 180], [164, 142], [190, 160], [150, 170], [132, 186], [116, 204], [84, 206]] as Point[]).map(([u, v]) => sketched(u, v));

/**
 * La coque dure des années 80-90 : grosse et ronde, percée de trous ovales, barrée d'aplats fluo.
 */
export const RETRO: HelmetDesign = {
  ...RETRO_SHELL,
  taper: { rearWidth: 0, rearHeight: 0, frontWidth: 0.04, rearEnd: -0.115 },
  tail: { z: -0.3, slope: 0, round: 0.01 },
  // Sans la bosse d'oreille que le bord ajoute, déjà dans le croquis.
  rim: [[-0.115, 0.004], [-0.098, -0.001], [-0.074, -0.006], [-0.052, 0.01], [-0.018, 0.024], [0.026, 0.023], [0.075, 0.037], [0.123, 0.052], [0.14, 0.056]],
  smoothRim: true,
  foam: [[-0.16, 0.003], [0.15, 0.003]],
  blades: [
    ...bothSides<Blade>((s) => [
      oval(s, 222, 100, -38, 20),
      oval(s, 186, 92, -22, 22),
      oval(s, 146, 98, -48, 20),
      oval(s, 118, 128, -64, 18),
      oval(s, 224, 132, -30, 17),
      oval(s, 186, 128, -12, 20),
      oval(s, 146, 146, -40, 17),
      nuque(s),
    ]),
    crown(40, 17),
    crown(3, -21),
    crown(-37, -58),
  ],
  panels: [],
  reach: { top: 0, side: () => 0, front: 0, rear: () => 0 },
  ventDepth: 0.009,
  altLine: [[0, -1]],
  altFront: -1,
  decal: (y, z) => (inOutline(z, y, YELLOW) < 0 ? 'fluoYellow' : inOutline(z, y, PINK) < 0 ? 'fluoPink' : undefined),
  regions: { shell: 'shell', alt: 'shellAlt', liner: 'liner' },
};

// Le chrono de 1989 : la goutte à queue pointue, d'après le croquis validé (profil) et les photos d'un casque de
// l'époque (dessus, face). Silhouettes en (z, hauteur), du bout de la queue au front.
/** La coque se porte enfoncée : tout le dessin (silhouettes, bord, fentes, bande) descend d'autant sur la tête. */
const PURSUIT_DROP = 0.013;
const pursuitLow = (line: [number, number][]): [number, number][] => line.map(([z, y]) => [z, y - PURSUIT_DROP]);
const pursuitPoint = (u: number, v: number): Point => {
  const [z, y] = sketched(u, v);
  return [z, y - PURSUIT_DROP];
};
const PURSUIT_WAIST = pursuitLow([[-0.2, 0.062], [-0.17, 0.058], [-0.13, 0.059], [-0.07, 0.055], [-0.02, 0.058], [0.05, 0.061], [0.1, 0.066], [0.124, 0.068]]);
const PURSUIT_UP: [number, number][] = [[-0.2, 0.004], [-0.17, 0.026], [-0.13, 0.051], [-0.1, 0.073], [-0.043, 0.094], [0.02, 0.095], [0.061, 0.083], [0.092, 0.059], [0.113, 0.038], [0.126, 0.028]];
/** Vu de dessus : une goutte, la plus large juste derrière le front. */
const PURSUIT_HALF: [number, number][] = [[-0.2, 0.004], [-0.17, 0.034], [-0.13, 0.064], [-0.09, 0.083], [-0.04, 0.096], [0.01, 0.1], [0.05, 0.096], [0.09, 0.084], [0.113, 0.072], [0.126, 0.052]];
const PURSUIT_EGG = { centre: [0, 0.06 - PURSUIT_DROP, -0.01] as V3, r: { x: 0.1, y: 0.095, front: 0.136, back: 0.19 }, n: 2.2 };

/** La direction, depuis le centre, du point du flanc (d'un côté `s`) vu de profil en (u, v) du croquis. */
function pursuitFlank(s: 1 | -1, u: number, v: number): V3 {
  const { centre: C, r: R, n: N } = PURSUIT_EGG;
  const [z, y] = pursuitPoint(u, v);
  const b = Math.abs(y - curve(PURSUIT_WAIST)(z)) / curve(PURSUIT_UP)(z);
  const x = curve(PURSUIT_HALF)(z) * Math.pow(Math.max(0.04, 1 - b ** N), 1 / N);
  return [(s * x) / R.x, (y - C[1]) / R.y, (z - C[2]) / (z > C[2] ? R.front : R.back)];
}

/** Une fente fine et courbe du front, effilée aux deux bouts. */
const slit = (s: 1 | -1, points: Point[]): Blade => points.map(([u, v], i) => [...pursuitFlank(s, u, v), i === 0 || i === points.length - 1 ? 0.0018 : 0.0058] as Blade[number]);

/** La bande du flanc, de la pointe de la queue au front. */
const SWOOSH: Point[] = ([[10, 148], [10, 148], [58, 133], [96, 122], [132, 113], [170, 111], [216, 118], [262, 136], [284, 156], [284, 156], [250, 149], [204, 145], [156, 151], [108, 164], [72, 153]] as Point[]).map(([u, v]) => pursuitPoint(u, v));
const SWOOSH_LINE = closedCurve(SWOOSH);

export const PURSUIT: HelmetDesign = {
  ...PURSUIT_EGG,
  taper: { rearWidth: 0, rearHeight: 0, frontWidth: 0, rearEnd: -0.16 },
  loft: { waist: PURSUIT_WAIST, up: PURSUIT_UP, half: PURSUIT_HALF, caps: [0.045, 0.006] },
  box: [[-0.13, -0.03, -0.22], [0.13, 0.19, 0.15]],
  tail: { z: -0.3, slope: 0, round: 0.01 },
  // Les oreilles libres ; derrière elles le bord descend, puis remonte droit jusqu'à la pointe.
  rim: pursuitLow([[-0.2, 0.061], [-0.161, 0.054], [-0.127, 0.044], [-0.098, 0.032], [-0.074, 0.018], [-0.05, 0.029], [-0.022, 0.036], [0.003, 0.038], [0.026, 0.031], [0.074, 0.045], [0.123, 0.052], [0.14, 0.055]]),
  foam: [[-0.2, 0.0035], [0.15, 0.0035]],
  blades: bothSides<Blade>((s) => [slit(s, [[239, 113], [226, 103], [209, 96]]), slit(s, [[211, 112], [197, 102], [179, 95]])]),
  panels: [],
  reach: { top: 0, side: () => 0, front: 0, rear: () => 0 },
  ventDepth: 0.007,
  altLine: [[0, -1]],
  altFront: -1,
  decal: (y, z) => (inOutline(z, y, SWOOSH_LINE) < 0 ? 'shellAlt' : undefined),
  regions: { shell: 'shell', alt: 'shellAlt', liner: 'liner' },
};
