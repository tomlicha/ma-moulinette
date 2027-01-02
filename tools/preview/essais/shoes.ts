/** Essai (jetable) : deux chaussures de compétition, et l'actuelle. x vers la pointe, y en haut. */
import { CatmullRomCurve3, Matrix4, SphereGeometry, TubeGeometry, Vector3 } from 'three';
import { REGION } from '../../../src/render/core/asset-contract.ts';
import { SHOE_LENGTH as L } from '../../../src/shared/running-shoe.ts';
import { bakeAo } from '../../assets/ao.ts';
import { GlbWriter } from '../../assets/gltf.ts';
import { MeshBuilder } from '../../assets/mesh.ts';
import { addRunningShoe } from '../../assets/running-shoe.ts';
import { grid, geo, sm, curve1, q, sides, type V } from './kit.ts';
import { optimise, compact } from './optimise.ts';

type F = (t: number) => number;
interface Design {
  t0: number;
  yb: F; yt: F; yc: F; wb: F; wt: F; wu: F;
  /** Galbe du flanc de la semelle (positif : bombé). */
  bulge: F;
  midRegion: (t: number, k: number) => number;
  /** Limites de zone (k), suivies par la grille pour un bord net. */
  cuts: (t: number) => number[];
  /** Retrait du flanc (fenêtre, rainures), en m. */
  inset: (t: number, k: number) => number;
  midPaint: (t: number, k: number) => number;
  upperPaint: (t: number, k: number) => number;
  collar: { radius: number; region: number };
  lace: number;
  tongue: number;
  extras: (b: MeshBuilder, s: Shoe) => void;
  /** Maillage allégé : juste assez fin pour les reliefs et les motifs peints de ce modèle. */
  fine: { ts: number; ks: number; ku: number };
}
interface Shoe {
  upper: (t: number, k: number, side: number, lift?: number) => Vector3;
  mid: (t: number, k: number, side: number, lift?: number) => Vector3;
}

const x = (t: number) => t * L - L / 2;
const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
/** Stations resserrées aux deux bouts. */
const stations = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * (0.5 * (i / n) + 0.5 * (0.5 - 0.5 * Math.cos((Math.PI * i) / n))));
/** Arrondi des bouts, vus de dessus. */
const ends = (t: number, a: number, b: number, ra: number, rb: number) => {
  const f = (d: number, r: number) => (d >= r ? 1 : Math.sqrt(Math.max(0, 1 - (1 - d / r) ** 2)));
  return Math.min(f(t - a, ra), f(b - t, rb)) ** 0.85;
};

function tube(b: MeshBuilder, pts: Vector3[], radius: number, region: number, o: { closed?: boolean; paint?: number } = {}) {
  const g = new TubeGeometry(new CatmullRomCurve3(pts, o.closed), q(Math.max(16, pts.length * 3), Math.max(10, Math.round(pts.length * 1.5))), radius, sides(radius), o.closed);
  geo(b, g, region, (p) => p.clone(), 1, o.paint ?? 0);
}

function build(d: Design): MeshBuilder {
  const b = new MeshBuilder();
  const U0 = 0, U1 = 0.988;

  /* ---------- Semelle ---------- */
  const mid = (t: number, k: number, side: number, lift = 0) => {
    const e = ends(t, d.t0, 1, d.t0 < -0.05 ? 0.075 : 0.13, 0.15);
    const yb = d.yb(t), yt = Math.max(d.yt(t), yb + 0.003);
    const z = (d.wb(t) + (d.wt(t) - d.wb(t)) * k + d.bulge(t) * Math.sin(Math.PI * k) - d.inset(t, k) + lift) * e;
    return new Vector3(x(t), yb + 0.005 * Math.min(1, e * 2) + (yt - yb - 0.007) * k, side * Math.max(0, z));
  };
  const ts = [...stations(d.t0, 1, q(170, d.fine.ts)), 0.535, 0.56, 0.79, 0.815].sort((a, c) => a - c);
  const bounds = (t: number) => [0, ...d.cuts(t).map((c) => Math.min(0.99, Math.max(0.01, c))).sort((a, c) => a - c), 1];
  const parts = d.cuts(0).length + 1, per = Math.ceil(q(54, d.fine.ks) / parts);
  const ks = range(0, parts, parts * per);
  const kAt = (t: number, u: number) => {
    const bb = bounds(t), i = Math.min(parts - 1, Math.floor(u));
    return bb[i]! + (bb[i + 1]! - bb[i]!) * (u - i);
  };
  for (const side of [1, -1]) {
    grid(b, ts, ks, (t, u) => mid(t, kAt(t, u), side), (t, u) => d.midRegion(t, kAt(t, u)), { outward: [0, 0, side], paint: (t, u) => d.midPaint(t, kAt(t, u)) });
    // Dessous et arête basse.
    grid(b, ts, [0, 0.5, 0.86, 1], (t, u) => {
      const p = mid(t, 0, side);
      return new Vector3(p.x, d.yb(t) + (u === 1 ? p.y - d.yb(t) : u === 0.86 ? 0.0012 : 0), p.z * (u === 1 ? 1 : u === 0.86 ? 0.94 : u));
    }, (t, u) => (t < 0.045 && u < 0.8 ? REGION.runFoam : REGION.sole), { outward: [0, -1, 0] });
    // Lèvre du dessus, jusqu'à la tige.
    grid(b, ts, [0, 0.35, 1], (t, u) => {
      const p = mid(t, 1, side);
      const e = ends(Math.min(Math.max(t, U0), U1), U0, U1, 0.09, 0.13);
      const inner = side * d.wu(t) * e * 0.96;
      return new Vector3(p.x, p.y + (u === 0 ? 0 : 0.002), p.z * (1 - u) + (u === 0.35 ? p.z * 0 : 0) + (u === 0.35 ? p.z * 0.35 - inner * 0.35 : 0) + inner * u);
    }, (t) => d.midRegion(t, 1), { outward: [0, 1, 0] });
  }

  /* ---------- Tige ---------- */
  const open = (t: number) => 0.027 * sm(0.015, 0.09, t) * sm(0.47, 0.33, t);
  const upper = (t: number, k: number, side: number, lift = 0) => {
    const e = ends(t, U0, U1, 0.085, 0.14);
    const yt = d.yt(t) - 0.003, yc = Math.max(d.yc(t), yt + 0.004);
    const wo = open(t) * e, wu = Math.max(d.wu(t) * e, wo);
    const z = wo + (wu - wo) * Math.max(0, 1 - k ** 2.4) ** 0.62;
    const y = yt + (yc - yt) * Math.sin((k * Math.PI) / 2) ** 0.92;
    // Le talon se referme vers l'avant en montant.
    const lean = 0.017 * k ** 1.6 * sm(0.16, 0, t);
    const p = new Vector3(x(t) + lean, y, side * z);
    if (lift) {
      const dk = 0.01;
      const a = upper(t, Math.max(0, k - dk), side), c = upper(t, Math.min(1, k + dk), side);
      const u = upper(Math.min(U1, t + 0.005), k, side).sub(upper(Math.max(U0, t - 0.005), k, side));
      const n = u.cross(c.sub(a)).normalize();
      if (n.z * side + n.y < 0) n.negate();
      p.addScaledVector(n, lift);
    }
    return p;
  };
  const tu = stations(U0, U1, 130);
  const ku = range(0, 1, q(30, d.fine.ku)).map((k) => 1 - (1 - k) ** 1.25);
  for (const side of [1, -1])
    grid(b, tu, ku, (t, k) => upper(t, k, side), () => REGION.runUpper, { outward: [0, 0.5, side], paint: (t, k) => d.upperPaint(t, k) });

  /* ---------- Ouverture : doublure, col, languette ---------- */
  const to = range(0.02, 0.465, q(40, 24));
  for (const side of [1, -1])
    grid(b, to, [0, 0.5, 1], (t, u) => {
      const r = upper(t, 1, side);
      return new Vector3(r.x, r.y - (r.y - d.yt(t) - 0.006) * u, r.z * (1 - 0.15 * u));
    }, () => REGION.liner, { outward: [0, 0, -side] });
  grid(b, to, [-1, 0, 1], (t, v) => new Vector3(upper(t, 1, 1).x, d.yt(t) + 0.006, v * upper(t, 1, 1).z * 0.85), () => REGION.liner, { outward: [0, 1, 0] });
  const rim = [...range(0.03, 0.44, 22).map((t) => upper(t, 1, 1)), ...range(0.44, 0.03, 22).map((t) => upper(t, 1, -1))];
  tube(b, rim, d.collar.radius, d.collar.region, { closed: true });
  // La languette, qui remonte sous les lacets.
  for (const drop of [0, 0.004])
  grid(b, range(0, 1, q(14, 10)), range(-1, 1, q(10, 8)), (u, v) => {
    const t = 0.49 - 0.14 * u;
    const y = d.yc(0.49) - 0.004 + (d.tongue - d.yc(0.49) + 0.004) * u;
    const w = 0.015 + 0.006 * Math.sin(Math.PI * Math.min(1, u * 0.8));
    return new Vector3(x(t), y - drop - 0.006 * v * v + 0.002 * (u > 0.9 ? (u - 0.9) * 10 : 0), v * w * (u > 0.85 ? 1 - 0.3 * (u - 0.85) / 0.15 : 1));
  }, () => REGION.runUpper, { outward: [0.3, 1, 0], paint: (u) => (u > 0.93 ? -0.75 : -0.06) });

  /* ---------- Lacets ---------- */
  const onTop = (t: number, z: number) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2;
      if (Math.abs(upper(t, m, 1).z) > Math.abs(z)) lo = m;
      else hi = m;
    }
    const p = upper(t, lo, z >= 0 ? 1 : -1);
    return new Vector3(p.x, p.y + 0.0026, z);
  };
  const N = 5, T0 = 0.475, step = 0.043;
  for (let i = 0; i < N; i++)
    for (const s of [1, -1]) {
      const a = T0 + i * step, w = 0.017 - 0.001 * i;
      tube(b, range(0, 1, 8).map((u) => onTop(a + step * u, s * w * (1 - 2 * u)).add(new Vector3(0, 0.0012 * Math.sin(Math.PI * u) * (s + 1), 0))), 0.0021, d.lace);
      const eye = onTop(a, s * (w + 0.002));
      tube(b, range(0, 1, 8).map((u) => eye.clone().add(new Vector3(0.0035 * Math.cos(u * 6.283), -0.001, 0.0035 * Math.sin(u * 6.283)))).slice(0, -1), 0.0011, REGION.liner, { closed: true });
    }
  // Le nœud : deux boucles et deux brins.
  const knot = onTop(T0 - 0.006, 0).add(new Vector3(0, 0.004, 0));
  for (const s of [1, -1]) {
    const at = (dx: number, dy: number, dz: number) => knot.clone().add(new Vector3(dx, dy, s * dz));
    tube(b, [at(0, 0, 0), at(-0.008, 0.009, 0.014), at(0.002, 0.007, 0.026), at(0.008, -0.002, 0.018), at(0.002, 0, 0.003)], 0.002, d.lace);
    tube(b, [at(0, 0, 0), at(0.012, 0.002, 0.012), at(0.018, -0.008, 0.026), at(0.018, -0.022, 0.034)], 0.002, d.lace);
  }
  tube(b, [knot.clone().add(new Vector3(0, 0, -0.005)), knot.clone().add(new Vector3(0, 0.003, 0)), knot.clone().add(new Vector3(0, 0, 0.005))], 0.0033, d.lace);

  d.extras(b, { upper, mid });
  bakeAo({ mesh: b }, [{ mesh: b }], { radius: 0.035, cell: 0.003, strength: 0.55 });
  return b;
}

/** Un aplat posé sur le flanc, le long d'une ligne brisée (t, k) dont chaque point a sa demi-largeur en k. */
function mark(b: MeshBuilder, s: Shoe, line: [number, number, number][], region: number, lift = 0.0009, paint = 0) {
  const pts: [number, number, number][] = [];
  for (let i = 0; i < line.length - 1; i++)
    for (let j = 0; j < q(14, 9); j++) {
      const u = j / q(14, 9), a = line[i]!, c = line[i + 1]!;
      pts.push([a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u, a[2] + (c[2] - a[2]) * u]);
    }
  pts.push(line[line.length - 1]!);
  for (const side of [1, -1]) {
    const v0 = b.positions.length / 3, i0 = b.indices.length;
    grid(b, range(0, pts.length - 1, pts.length - 1), range(-1, 1, q(6, 4)), (i, v) => {
      const [t, k, w] = pts[Math.round(i)]!;
      return s.upper(t, Math.min(0.97, Math.max(0.02, k + v * w)), side, q(lift, lift + 0.0002));
    }, () => region, { outward: [0, 0.4, side], paint: () => paint });
    // Le ruban se replie sur lui-même aux angles : chaque face et chaque normale regardent dehors (le jeu ne dessine que l'avant).
    const out = new Vector3(0, 0.4, side);
    for (let v = v0; v < b.positions.length / 3; v++)
      if (new Vector3().fromArray(b.normals, v * 3).dot(out) < 0) for (let k = 0; k < 3; k++) b.normals[v * 3 + k]! *= -1;
    for (let t = i0; t < b.indices.length; t += 3) {
      const [a, c, d] = [0, 1, 2].map((k) => new Vector3().fromArray(b.positions, b.indices[t + k]! * 3)) as [Vector3, Vector3, Vector3];
      if (c.sub(a).cross(d.sub(a)).dot(out) < 0) [b.indices[t + 1], b.indices[t + 2]] = [b.indices[t + 2]!, b.indices[t + 1]!];
    }
  }
}

/** Le creux des capsules : un contour arrondi (superellipse), de 0 sur le bord à 1 au fond. */
const hollow = (t: number, k: number) => {
  const r = (Math.abs((t - 0.677) / 0.135) ** 3 + Math.abs((k - 0.36) / 0.34) ** 3) ** (1 / 3);
  // Entre les deux capsules, une cloison de mousse reste en place.
  return sm(1, 0.72, r) * (1 - 0.75 * sm(0.016, 0.004, Math.abs(t - 0.678)));
};

/* ---------- Fusée : mousse très haute, talon en aile, fenêtre à l'avant ---------- */
const rocket: Design = {
  t0: -0.085,
  yb: curve1([[-0.085, 0.056], [-0.04, 0.047], [-0.005, 0.03], [0.03, 0.013], [0.08, 0.003], [0.13, 0], [0.52, 0], [0.66, 0.002], [0.8, 0.009], [0.9, 0.021], [1, 0.042]]),
  yt: curve1([[-0.085, 0.063], [-0.04, 0.078], [-0.005, 0.087], [0.06, 0.082], [0.2, 0.078], [0.36, 0.067], [0.52, 0.056], [0.68, 0.051], [0.82, 0.052], [0.92, 0.055], [1, 0.055]]),
  yc: curve1([[0, 0.154], [0.05, 0.158], [0.13, 0.141], [0.25, 0.134], [0.36, 0.146], [0.45, 0.14], [0.56, 0.114], [0.7, 0.089], [0.82, 0.08], [0.93, 0.073], [1, 0.062]]),
  wb: curve1([[-0.085, 0.022], [0.04, 0.046], [0.15, 0.05], [0.4, 0.036], [0.56, 0.05], [0.72, 0.063], [0.9, 0.052], [1, 0.04]]),
  wt: curve1([[-0.085, 0.022], [-0.03, 0.046], [0.04, 0.056], [0.15, 0.058], [0.4, 0.048], [0.66, 0.064], [0.83, 0.062], [0.93, 0.053], [1, 0.04]]),
  wu: curve1([[0, 0.045], [0.08, 0.05], [0.25, 0.049], [0.45, 0.046], [0.66, 0.058], [0.83, 0.057], [0.93, 0.049], [1, 0.035]]),
  bulge: curve1([[-0.085, 0], [0.1, 0.004], [0.3, -0.004], [0.5, 0.002], [0.9, 0.003]]),
  cuts: () => [],
  midRegion: () => REGION.runFoam,
  inset: (t, k) => {
    // Une arête en biais sur le talon, comme une mousse moulée.
    const crease = 0.0045 * sm(0.05, 0, Math.abs(k - (0.28 + 1.35 * (0.3 - t)))) * sm(0.42, 0.3, t);
    return 0.011 * hollow(t, k) + crease;
  },
  // Le creux des capsules reste en mousse, à peine ombré.
  midPaint: (t, k) => -0.025 * (1 - k) - 0.16 * hollow(t, k),
  upperPaint: (t, k) => 0.05 * Math.sin(t * 420) * Math.sin(k * 120) + 0.22 * sm(0.55, 0.9, t) * sm(0.1, 0.6, k) - 0.05 * sm(0.14, 0.02, k),
  collar: { radius: 0.0048, region: REGION.runUpper },
  lace: REGION.runFoam,
  tongue: 0.155,
  fine: { ts: 112, ks: 40, ku: 30 },
  extras: (b, s) => {
    // Les deux capsules dans la fenêtre, striées, et la cloison de mousse entre elles.
    for (const side of [1, -1]) {
      for (const t of [0.615, 0.74]) {
        const c = s.mid(t, 0.35, side).clone();
        const pod = new SphereGeometry(1, q(28, 18), q(18, 12)).scale(0.0165, 0.0115, 0.0095);
        geo(b, pod, REGION.fluoYellow, (p) => p.clone().add(c).add(new Vector3(0, 0, side * 0.002)));
        for (const dy of [-0.004, 0.004]) {
          const ring = Array.from({ length: q(24, 12) }, (_, i) => {
            const a = (i / q(23, 11)) * Math.PI;
            const r = Math.sqrt(1 - (dy / 0.0115) ** 2);
            return c.clone().add(new Vector3(-Math.cos(a) * 0.0166 * r, dy, side * (0.002 + Math.sin(a) * 0.0097 * r)));
          });
          tube(b, ring, 0.0007, REGION.fluoYellow, { paint: -0.45 });
        }
      }
    }
    // Notre éclair, du talon vers la pointe.
    mark(b, s, [[0.15, 0.82, 0.018], [0.47, 0.34, 0.095], [0.445, 0.53, 0.072], [0.88, 0.12, 0.006]], REGION.jerseyAlt);
    // La patte de talon.
    const back = [0.25, 0.5, 0.75, 1].map((k) => s.upper(0.0015, k, 1).setZ(0).add(new Vector3(-0.0022, 0, 0)));
    const top = back[back.length - 1]!;
    tube(b, [...back, top.clone().add(new Vector3(-0.012, 0.016, 0)), top.clone().add(new Vector3(0.002, 0.022, 0)), top.clone().add(new Vector3(0.012, 0.004, 0))], 0.0032, REGION.jerseyAlt);
  },
};

/* ---------- Céleste : grosse bascule, mousse striée à deux tons, tige en dégradé ---------- */
const sky: Design = {
  t0: -0.028,
  yb: curve1([[-0.028, 0.045], [0, 0.022], [0.06, 0.005], [0.13, 0], [0.48, 0], [0.62, 0.003], [0.76, 0.013], [0.88, 0.029], [1, 0.054]]),
  yt: curve1([[-0.028, 0.068], [0.01, 0.079], [0.15, 0.074], [0.35, 0.064], [0.55, 0.058], [0.7, 0.058], [0.85, 0.061], [1, 0.066]]),
  yc: curve1([[0, 0.146], [0.05, 0.15], [0.13, 0.13], [0.25, 0.122], [0.37, 0.136], [0.45, 0.132], [0.56, 0.108], [0.7, 0.088], [0.82, 0.08], [0.93, 0.075], [1, 0.07]]),
  wb: curve1([[-0.028, 0.035], [0.06, 0.047], [0.2, 0.046], [0.42, 0.041], [0.68, 0.061], [0.85, 0.056], [1, 0.04]]),
  wt: curve1([[-0.028, 0.04], [0.06, 0.055], [0.2, 0.055], [0.42, 0.05], [0.68, 0.064], [0.85, 0.06], [1, 0.043]]),
  wu: curve1([[0, 0.044], [0.08, 0.049], [0.25, 0.048], [0.45, 0.046], [0.66, 0.058], [0.83, 0.056], [0.93, 0.048], [1, 0.035]]),
  bulge: curve1([[-0.028, 0.002], [0.1, 0.006], [0.4, 0.001], [0.7, 0.004], [1, 0.001]]),
  // Liseré rouge en haut ; talon en mousse blanche, avant à la couleur de la chaussure.
  cuts: (t) => [0.78 - 1.25 * (t - 0.12), 0.9],
  midRegion: (t, k) => (k > 0.9 ? REGION.fluoPink : k < 0.78 - 1.25 * (t - 0.12) ? REGION.runFoam : REGION.runUpper),
  inset: (t, k) => {
    const groove = Math.max(0, Math.sin((k * 6 - t * 4) * 2 * Math.PI)) ** 3;
    const step = 0.004 * sm(0.07, 0, Math.abs(k - 0.9));
    return (k < 0.88 ? 0.0009 * groove : 0) + step;
  },
  midPaint: (t, k) => (k < 0.9 ? -0.1 * Math.max(0, Math.sin((k * 6 - t * 4) * 2 * Math.PI)) ** 3 : 0),
  upperPaint: (t, k) => {
    const dark = sm(0.66, 0.16, t + 0.16 * (1 - k)) * sm(-0.1, 0.45, k);
    const line = Math.abs(Math.sin((t * 46 + k * 5) * Math.PI)) < 0.3 ? -0.1 : 0;
    return -0.9 * dark + line * (1 - dark);
  },
  collar: { radius: 0.0055, region: REGION.jerseyAlt },
  lace: REGION.jerseyAlt,
  tongue: 0.143,
  fine: { ts: 100, ks: 46, ku: 24 },
  extras: (b, s) => {
    // Nos deux chevrons, pointés vers l'avant.
    mark(b, s, [[0.21, 0.8, 0.042], [0.5, 0.41, 0.066], [0.26, 0.11, 0.028]], REGION.runFoam);
    mark(b, s, [[0.45, 0.74, 0.016], [0.68, 0.39, 0.042], [0.49, 0.09, 0.012]], REGION.runFoam);
  },
};

const current = () => {
  const b = new MeshBuilder();
  addRunningShoe(b, new Matrix4(), { joints: [0], weights: [1] });
  bakeAo({ mesh: b }, [{ mesh: b }], { radius: 0.05, cell: 0.004, strength: 0.5 });
  return b;
};

const all: Record<string, () => MeshBuilder> = { actuelle: current, fusee: () => build(rocket), celeste: () => build(sky) };
for (const name of process.argv.slice(2)) {
  const b = all[name]!();
  if (process.env.OPT) {
    console.log(name, optimise(b, { from: 0, to: b.triangleCount, occluders: 'self' }));
    compact(b);
  }
  const w = new GlbWriter();
  w.doc.createScene('chaussure').addChild(w.doc.createNode(name).setMesh(w.mesh(name, b)));
  await w.write(new URL(`./${name}${process.env.OPT ? '-opt' : ''}.glb`, import.meta.url).pathname);
  console.log(name, b.triangleCount);
}
export type { V };
