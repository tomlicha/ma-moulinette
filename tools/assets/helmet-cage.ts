/**
 * Le casque rétro à boudins de cuir : un large bandeau rembourré qui fait le tour de la tête, des bandes rembourrées
 * tendues d'avant en arrière par-dessus, une traverse plate, les attaches rivetées des sangles et les piqûres ; les
 * cheveux se voient entre les bandes. La référence est un casque à boudins réel (choisi par Tom) ; de profil, les
 * bandes suivent le croquis qu'il a validé. En distances (repère de la tête), comme les coques de `helmet.ts`.
 */
import { REGION } from '../../src/render/core/asset-contract.ts';
import { FIGURE } from './figure.ts';
import { hairPoints } from './hair.ts';
import { hairCover } from './head.ts';
import { curve, smoothLine, type Helmet, type Patch } from './helmet.ts';
import { smooth } from './mesh.ts';
import { smin, type V3 } from './sdf.ts';

type Point = [z: number, y: number];

/** Un point du croquis validé (superposé à la tête rendue, divisé par `HEAD_SCALE`) : (z, y) de la tête. */
const sketch = (u: number, v: number): Point => [(u * 0.0014083 - 0.24288) / 1.07, (0.27544 - v * 0.0014083) / 1.07];

/** Les courbes du croquis (des Bézier quadratiques à la suite), en points. */
function traced(start: [number, number], ...segments: [control: [number, number], end: [number, number]][]): Point[] {
  const out: Point[] = [sketch(...start)];
  let from = start;
  for (const [control, end] of segments) {
    for (let k = 1; k <= 5; k++) {
      const t = k / 5;
      const at = (i: 0 | 1) => (1 - t) ** 2 * from[i] + 2 * t * (1 - t) * control[i] + t ** 2 * end[i];
      out.push(sketch(at(0), at(1)));
    }
    from = end;
  }
  return out;
}

/** Les trois traits du croquis, d'avant en arrière : la bande du sommet, puis les deux de chaque flanc. */
const CREST = traced([256, 150], [[238, 100], [180, 86]], [[116, 90], [98, 160]]);
const MIDDLE = traced([248, 152], [[212, 116], [164, 116]], [[128, 124], [110, 170]]);
const LOW = traced([244, 164], [[214, 142], [176, 142]], [[142, 148], [120, 188]]);

/** La hauteur du bas de l'arche : à cette hauteur, une bande est au plus large. */
const BASE = 0.03;
/** La forme d'une section de l'arche : entre l'ellipse et le carré. */
const ARCH = 2.2;
/** La demi-largeur de l'arche selon z : celle de la tête coiffée, plus l'épaisseur du cuir. */
const WIDTH = curve([[-0.105, 0.03], [-0.09, 0.056], [-0.07, 0.076], [-0.05, 0.087], [-0.03, 0.093], [-0.01, 0.095], [0.01, 0.095], [0.03, 0.093], [0.05, 0.088], [0.07, 0.08], [0.09, 0.07], [0.105, 0.055], [0.12, 0.025]]);
/** La ligne du sommet selon z : la bande du milieu. */
const TOP = curve([...CREST].reverse());

/** Le milieu du bandeau, d'un côté, du front à la nuque (x, y, z) ; l'autre côté est son miroir. */
const RIM: V3[] = [
  [0, 0.052, 0.116], [0.03, 0.051, 0.112], [0.055, 0.049, 0.1], [0.073, 0.046, 0.078], [0.086, 0.042, 0.047], [0.093, 0.038, 0.012],
  [0.093, 0.034, -0.022], [0.087, 0.029, -0.052], [0.073, 0.023, -0.076], [0.049, 0.019, -0.094], [0.022, 0.018, -0.103], [0, 0.018, -0.105],
];

const mirrored = (p: V3): V3 => [-p[0], p[1], p[2]];
const rimLoop = smoothLine([mirrored(RIM[1]!), ...RIM, mirrored(RIM.at(-2)!)]).slice(6, -6);
/** Le point du bandeau (du côté x positif) le plus proche de (z, y) : une bande y naît et y meurt. */
const onRim = ([z, y]: Point): V3 => rimLoop.reduce((best, p) => (Math.hypot(p[2] - z, p[1] - y) < Math.hypot(best[2] - z, best[1] - y) ? p : best));

/** La demi-largeur de l'arche à (z, y). */
const archX = (z: number, y: number) => {
  const up = Math.min(0.98, Math.max(0, (y - BASE) / Math.max(0.001, TOP(z) - BASE)));
  return WIDTH(z) * (1 - up ** ARCH) ** (1 / ARCH);
};

/**
 * La bande qui a ce trait pour profil, du côté x positif : posée sur l'arche, d'un bout à l'autre du bandeau. Vers
 * l'avant et l'arrière elle se resserre vers le milieu : vues de dessus, les bandes se rassemblent en faisceau.
 */
function strip(profile: Point[], front: Point, back: Point): V3[] {
  const [start, end] = [onRim(front), onRim(back)];
  const across = profile.map(([z, y]): V3 => {
    const pinched = archX(z, y) * (1 - 0.42 * smooth(0.035, 0.1, z)) * (1 - 0.2 * smooth(-0.04, -0.095, z));
    // Jamais plus près du milieu que son bout : sinon la bande fait un S et croise sa voisine en une bosse.
    return [Math.max(pinched, z > 0.04 ? start[0] : z < -0.04 ? end[0] : 0), y, z];
  });
  return smoothLine([start, ...across.slice(1, -1), end]);
}

const sides = (path: V3[]) => [path, path.map(mirrored)];

/**
 * La paire de bandes du dessus, entre celle du sommet et les flancs : sans elle, le dessus reste troué. À cette part de
 * la demi-largeur de l'arche ; de profil, elle se confond presque avec le trait du sommet.
 */
const INNER_AT = 0.43;
const INNER = CREST.map(([z, y]): Point => [z, BASE + (y - BASE) * (1 - INNER_AT ** ARCH) ** (1 / ARCH)]);

interface Section {
  /** Demi-largeur (le long de la tête) et demi-épaisseur. */
  wide: number;
  thick: number;
  /** La part de sa section qu'une bande garde à ses bouts. */
  tip: number;
  /** À cette distance des bords, sa piqûre ; absent : sans piqûre. */
  stitch?: number;
}
const PAD: Section = { wide: 0.0112, thick: 0.007, tip: 0.66, stitch: 0.0029 };
const BELT: Section = { wide: 0.0132, thick: 0.0068, tip: 1, stitch: 0.0034 };
/** Le jonc cousu au bord haut du bandeau. */
const WELT: Section = { wide: 0.0038, thick: 0.0046, tip: 1 };
const FLAT: Section = { wide: 0.0082, thick: 0.0022, tip: 1, stitch: 0.0022 };
const STRAP: Section = { wide: 0.0056, thick: 0.0017, tip: 1, stitch: 0.0016 };
/** La section d'une bande : un rectangle aux angles ronds. */
const SQUARE = 2.8;
/** Sur cette longueur, une bande s'amincit avant d'entrer dans le bandeau. */
const TAPER = 0.028;

interface Tube extends Section {
  path: V3[];
  /** La longueur parcourue au début de chaque segment, et en tout. */
  run: number[];
  lo: V3;
  hi: V3;
  /** Le sens de l'épaisseur au point le plus proche : vers l'extérieur de la tête. */
  outward: (q: V3) => V3;
}

const tube = (path: V3[], section: Section, outward: Tube['outward']): Tube => ({
  ...section,
  path,
  run: path.reduce<number[]>((all, p, i) => (i ? [...all, all[i - 1]! + Math.hypot(...p.map((v, c) => v - path[i - 1]![c]!))] : [0]), []),
  lo: [0, 1, 2].map((c) => Math.min(...path.map((p) => p[c]!))) as V3,
  hi: [0, 1, 2].map((c) => Math.max(...path.map((p) => p[c]!))) as V3,
  outward,
});

/** Le sens de l'épaisseur en `q`, d'équerre avec la bande (`along`, de longueur 1). */
function normalAt(out: V3, along: V3): V3 {
  const lean = out[0] * along[0] + out[1] * along[1] + out[2] * along[2];
  const n = out.map((v, c) => v - lean * along[c]!) as V3;
  const size = Math.hypot(...n) || 1;
  return [n[0] / size, n[1] / size, n[2] / size];
}

const overArch = ([x, y, z]: V3): V3 => [x, y - BASE, z * 0.6];

/** Les cheveux des deux coureurs, tassés comme ils le sont sous un casque. */
const HAIR = Object.values(FIGURE).flatMap(({ face }) => hairPoints(face, hairCover));
/** Ce qu'il reste de cuir au-dessus des cheveux, au plus juste. */
const OVER_HAIR = 0.0042;

/**
 * La bande, soulevée là où les cheveux la traverseraient : son dos reste au-dessus d'eux. Le soulèvement est lissé le
 * long de la bande, sans toucher à ses bouts, pris dans le bandeau.
 */
function lifted(path: V3[], { wide, thick }: Section): V3[] {
  const normals = path.map((q, i) => {
    const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
    const length = Math.hypot(...b.map((v, c) => v - a[c]!)) || 1;
    const along = b.map((v, c) => (v - a[c]!) / length) as V3;
    return { n: normalAt(overArch(q), along), along };
  });
  const need = path.map((q, i) => {
    const { n, along } = normals[i]!;
    let lift = 0;
    for (const p of HAIR) {
      const d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]] as const;
      if (Math.abs(d[0]) > 0.03 || Math.abs(d[1]) > 0.03 || Math.abs(d[2]) > 0.03) continue;
      const up = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
      const on = d[0] * along[0] + d[1] * along[1] + d[2] * along[2];
      if (Math.hypot(...d) ** 2 - up * up - on * on > (wide * 0.9) ** 2 || Math.abs(on) > 0.006) continue;
      lift = Math.max(lift, up + OVER_HAIR - thick);
    }
    return lift;
  });
  // Le plus haut besoin du voisinage, puis sa moyenne : une courbe sans bosse, qui ne redescend jamais sous le besoin.
  const around = (values: number[], i: number, pick: (v: number[]) => number) => pick(values.slice(Math.max(0, i - 5), i + 6));
  const top = need.map((_, i) => around(need, i, (v) => Math.max(...v)));
  const smoothed = top.map((_, i) => around(top, i, (v) => v.reduce((s, x) => s + x, 0) / v.length));
  return path.map((q, i) => {
    const up = smoothed[i]! * Math.min(1, i / 3, (path.length - 1 - i) / 3);
    return q.map((v, c) => v + up * normals[i]!.n[c]!) as V3;
  });
}
const sideways = ([x, , z]: V3): V3 => [x, 0, z];

/** La traverse plate, sous les bandes, d'un côté du bandeau à l'autre par le sommet. */
const BAND_Z = -0.024;
const CROSS = smoothLine(
  Array.from({ length: 13 }, (_, i): V3 => {
    const a = (Math.PI * i) / 12;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return [Math.sign(c) * (WIDTH(BAND_Z) - 0.004) * Math.abs(c) ** (2 / ARCH), BASE + (TOP(BAND_Z) - BASE - 0.006) * Math.max(0, s) ** (2 / ARCH), BAND_Z];
  }),
);

/** Les attaches des sangles : elles passent par-dessus le bandeau et descendent rejoindre celles du coureur, avec un rivet. */
const LOOPS = [
  { z: 0.036, end: [0.0765, 0.022, 0.035] as V3 },
  { z: -0.056, end: [0.072, 0.012, -0.064] as V3 },
].map(({ z, end }) => {
  const [x, y] = rimLoop.reduce((best, p) => (p[0] > 0 && Math.abs(p[2] - z) < Math.abs(best[2] - z) ? p : best));
  const out = x + BELT.thick + 0.0008;
  const path = smoothLine([[x - 0.001, y + BELT.wide + 0.004, z], [out, y + BELT.wide * 0.8, z], [out + 0.0004, y, z], [out, y - BELT.wide, z], end]);
  return { path, rivet: [out + STRAP.thick, y - 0.0085, z] as V3 };
});

const STRIPS: Tube[] = [
  smoothLine([onRim([0.12, 0.05]), ...CREST.slice(1, -1).map(([z, y]): V3 => [0, y, z]), [0, 0.048, -0.103], onRim([-0.105, 0.018])]),
  ...sides(strip(INNER, [0.113, 0.05], [-0.101, 0.018])),
  ...sides(strip(MIDDLE, [0.108, 0.049], [-0.09, 0.018])),
  ...sides(strip(LOW, [0.09, 0.046], [-0.074, 0.022])),
].map((path) => tube(lifted(path, PAD), PAD, overArch));
const BELTS: Tube[] = sides(rimLoop).map((path) => tube(path, BELT, sideways));
const TUBES: Tube[] = [
  ...STRIPS,
  ...BELTS,
  ...sides(rimLoop.map(([x, y, z]): V3 => [x, y + BELT.wide + 0.0012, z])).map((path) => tube(path, WELT, sideways)),
  tube(CROSS, FLAT, ([x, y]) => [x, y - BASE, 0]),
  ...LOOPS.flatMap(({ path }) => sides(path).map((p) => tube(p, STRAP, sideways))),
];
/** Au-delà, une bande ne compte plus : la distance à sa boîte suffit. */
const NEAR = 0.03;

/** La part de sa section qu'une bande garde à la distance `gone` de son début. */
const fullness = (t: Tube, gone: number) => t.tip + (1 - t.tip) * smooth(0, TAPER, Math.min(gone, t.run.at(-1)! - gone));

/** Distance du point à la bande. */
function reach(t: Tube, x: number, y: number, z: number): number {
  const away = Math.hypot(Math.max(0, t.lo[0] - x, x - t.hi[0]), Math.max(0, t.lo[1] - y, y - t.hi[1]), Math.max(0, t.lo[2] - z, z - t.hi[2]));
  if (away > NEAR) return away - t.wide;
  let best = Infinity;
  let q: V3 = t.path[0]!;
  let along: V3 = [0, 0, 1];
  let gone = 0;
  for (let i = 1; i < t.path.length; i++) {
    const a = t.path[i - 1]!;
    const b = t.path[i]!;
    const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const k = Math.min(1, Math.max(0, ((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / (bx * bx + by * by + bz * bz || 1)));
    const d = Math.hypot(x - a[0] - bx * k, y - a[1] - by * k, z - a[2] - bz * k);
    if (d < best) {
      best = d;
      q = [a[0] + bx * k, a[1] + by * k, a[2] + bz * k];
      along = [bx, by, bz];
      gone = t.run[i - 1]! + (t.run[i]! - t.run[i - 1]!) * k;
    }
  }
  const length = Math.hypot(...along) || 1;
  const n = normalAt(t.outward(q), along.map((v) => v / length) as V3);
  const up = (x - q[0]) * n[0] + (y - q[1]) * n[1] + (z - q[2]) * n[2];
  const side = Math.sqrt(Math.max(0, best * best - up * up));
  const full = fullness(t, gone);
  // Amincie, elle reste couchée à la même profondeur : c'est son dos qui descend.
  const lift = up + t.thick * (1 - full);
  return (((side / (t.wide * full)) ** SQUARE + Math.abs(lift / (t.thick * full)) ** SQUARE) ** (1 / SQUARE) - 1) * t.thick * full;
}

const solid = (x: number, y: number, z: number) => TUBES.reduce((d, t) => smin(d, reach(t, x, y, z), 0.0016), 1);

/** Longueur d'un point de piqûre, son pas, sa demi-largeur et sa hauteur au-dessus du cuir. */
const STITCH = { length: 0.0028, step: 0.0046, half: 0.00042, lift: 0.00045 };
const RIVET = { r: 0.0044, high: 0.0024, sides: 10 };

/** Les piqûres claires le long des bords de chaque bande, et les rivets : des pièces posées, trop fines pour le champ. */
function threads(): Patch {
  const points: V3[] = [];
  const normals: V3[] = [];
  const tris: number[] = [];
  const add = (p: V3, n: V3) => (points.push(p), normals.push(n), points.length - 1);
  for (const t of TUBES) {
    if (t.stitch === undefined) continue;
    for (let at = STITCH.step, i = 1; at < t.run.at(-1)! - STITCH.length; at += STITCH.step) {
      while (t.run[i]! < at) i++;
      const [a, b] = [t.path[i - 1]!, t.path[i]!];
      const k = (at - t.run[i - 1]!) / (t.run[i]! - t.run[i - 1]! || 1);
      const q = a.map((v, c) => v + (b[c]! - v) * k) as V3;
      const length = Math.hypot(...b.map((v, c) => v - a[c]!)) || 1;
      const along = b.map((v, c) => (v - a[c]!) / length) as V3;
      const n = normalAt(t.outward(q), along);
      const l: V3 = [n[1] * along[2] - n[2] * along[1], n[2] * along[0] - n[0] * along[2], n[0] * along[1] - n[1] * along[0]];
      const full = fullness(t, at);
      for (const side of [1, -1]) {
        const off = side * (t.wide * full - t.stitch);
        const high = t.thick * full * (1 - (Math.abs(off) / (t.wide * full)) ** SQUARE) ** (1 / SQUARE) - t.thick * (1 - full) + STITCH.lift;
        const centre = q.map((v, c) => v + off * l[c]! + high * n[c]!) as V3;
        // Sous une autre bande, ou décollée : pas de point.
        const d = solid(...centre);
        if (d < -0.00005 || d > 0.0012) continue;
        const corner = (u: number, v: number) => add(centre.map((w, c) => w + u * along[c]! + v * l[c]!) as V3, n);
        const [p0, p1, p2, p3] = [corner(-STITCH.length / 2, -STITCH.half), corner(STITCH.length / 2, -STITCH.half), corner(STITCH.length / 2, STITCH.half), corner(-STITCH.length / 2, STITCH.half)];
        tris.push(p0, p1, p2, p0, p2, p3);
      }
    }
  }
  for (const { rivet } of LOOPS)
    for (const s of [1, -1]) {
      const [x, y, z] = [rivet[0] * s, rivet[1], rivet[2]];
      const top = add([x + s * RIVET.high, y, z], [s, 0, 0]);
      const ring = Array.from({ length: RIVET.sides }, (_, i) => {
        const a = (2 * Math.PI * i) / RIVET.sides;
        return add([x, y + RIVET.r * Math.cos(a), z + RIVET.r * Math.sin(a)], [s * 0.5, 0.87 * Math.cos(a), 0.87 * Math.sin(a)]);
      });
      ring.forEach((p, i) => tris.push(...(s > 0 ? [top, p, ring[(i + 1) % ring.length]!] : [top, ring[(i + 1) % ring.length]!, p])));
    }
  // Chaque triangle tourné du côté de sa normale.
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [points[tris[i]!]!, points[tris[i + 1]!]!, points[tris[i + 2]!]!];
    const u = b.map((v, k) => v - a[k]!);
    const v = c.map((w, k) => w - a[k]!);
    const n = normals[tris[i + 1]!]!;
    if ((u[1]! * v[2]! - u[2]! * v[1]!) * n[0] + (u[2]! * v[0]! - u[0]! * v[2]!) * n[1] + (u[0]! * v[1]! - u[1]! * v[0]!) * n[2] < 0) [tris[i + 1], tris[i + 2]] = [tris[i + 2]!, tris[i + 1]!];
  }
  return { region: REGION.thread, points, normals, paint: points.map((): V3 => [0, 0, 0]), tris };
}

/** Le bas du bandeau selon z. */
const rimHeight = curve([...rimLoop].reverse().map((p): [number, number] => [p[2], p[1] - BELT.wide]).filter((p, i, all) => i === 0 || p[0] > all[i - 1]![0] + 1e-4));

/** Les bandes et leur épaisseur, pour vérifier que les cheveux ne les traversent pas. */
export const LEATHER_STRIPS: readonly { path: readonly V3[]; wide: number; thick: number }[] = STRIPS;

export const LEATHER: Helmet = {
  solid,
  // Sous la face extérieure des bandes : ce que les cheveux ne dépassent pas.
  cover: (x, y, z) => {
    const height = TOP(Math.min(0.11, Math.max(-0.098, z))) - BASE + PAD.thick;
    return Math.hypot((Math.abs(x) / (WIDTH(z) + BELT.thick)) ** (ARCH / 2), (Math.max(0, y - BASE) / height) ** (ARCH / 2)) - 1;
  },
  vents: () => 1,
  region: () => REGION.leather,
  stitches: threads(),
  rimCut: (y, z) => rimHeight(z) - y,
  triangles: 26000,
  box: [[-0.115, -0.012, -0.128], [0.115, 0.172, 0.14]],
};
