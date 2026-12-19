/**
 * Lunettes : un seul générateur pour tous les modèles, comme on dessine de vraies lunettes. Chaque modèle donne le
 * contour de ses verres, à plat, aux cotes réelles ; ce contour est posé sur une coque courbée (une ellipse autour de
 * la tête, inclinée vers les joues) que l'on avance juste assez pour laisser un jour avec le visage. La monture suit
 * exactement le bord du verre (en haut seulement, ou tout autour) ; les branches partent de la monture, filent sous le
 * casque et se posent sur le haut des oreilles.
 *
 * Repère de la tête (voir `head.ts`) : x vers la gauche, y vers le haut, z vers le visage, en mètres d'une tête réelle.
 * Sur la coque, `s` est la longueur d'arc depuis le milieu du nez (positive vers la gauche).
 */
import { Vector3 } from 'three';
import type { Glasses } from '../../src/domain/progress/wardrobe/glasses.ts';
import { GLASSES_REGIONS, REGION } from '../../src/render/core/asset-contract.ts';
import { HEAD_SCALE, toWorld, type Frame } from './head.ts';
import { loop, MeshBuilder, oval, polyline, roundEnds, smooth, type Skin } from './mesh.ts';

type V3 = [number, number, number];
type Sdf = (x: number, y: number, z: number) => number;
export type GlassesModel = Exclude<Glasses, 'none'>;

/** Un verre : centré en `s0` sur la coque, de demi-largeur `half` ; haut et bas (y) selon `u` de -1 (côté nez si s0 > 0 : u croît avec s) à 1. */
interface Lens {
  s0: number;
  half: number;
  top(u: number): number;
  bottom(u: number): number;
}

export interface GlassesSpec {
  /** Les verres côté gauche (s > 0) ; le droit est leur miroir. Un écran d'une pièce est centré en 0. */
  lenses: Lens[];
  /** Demi-largeurs de coque essayées (la plus petite saillie l'emporte) : petite pour un écran enveloppant, grande pour un verre plat. */
  shellA: [number, number];
  /** Inclinaison : le bas du verre se rapproche des joues. */
  tilt: number;
  /** Monture : en haut seulement (`top`, d'un bout à l'autre, pont compris), ou autour de chaque verre (`full`). */
  rim: 'top' | 'full';
  /** Section de la monture : épaisseur (vers l'avant), hauteur. */
  rimSection: [number, number];
  /** Section des branches : hauteur, épaisseur. */
  temple: [number, number];
  /** Hauteur du pont au-dessus du nez, pour une monture `full`. */
  bridgeY?: number;
}

const LENS_T = 0.002; // épaisseur du verre
const EYE_Y = 0.0112;

/* ---------- Contours, aux cotes de produits réels ---------- */

const sstep = smooth;
/** Coins arrondis de rayon `r` aux deux bouts d'un verre de demi-largeur `half` : ce qu'il faut retirer en haut et en bas. */
const corner = (u: number, half: number, r: number) => {
  const w = Math.max(0, (Math.abs(u) - (1 - r / half)) / (r / half));
  return r * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, w) ** 2)));
};

/** Grand écran : 13 cm de corde, 5 cm devant l'œil, 3 cm aux tempes, échancrure du nez de 34 × 25 mm, jusqu'à l'arête du nez. */
const SHIELD_HALF = 0.077;
const shield: GlassesSpec = {
  lenses: [
    {
      s0: 0,
      half: SHIELD_HALF,
      top: (u) => 0.033 - 0.008 * u * u - corner(u, SHIELD_HALF, 0.007),
      bottom: (u) => {
        const s = Math.abs(u) * SHIELD_HALF;
        const notch = 0.025 * (1 - sstep(0.004, 0.019, s));
        return -0.019 + 0.014 * sstep(0.5, 1, Math.abs(u)) + notch + corner(u, SHIELD_HALF, 0.007);
      },
    },
  ],
  shellA: [0.066, 0.1],
  tilt: (8 * Math.PI) / 180,
  rim: 'top',
  rimSection: [0.003, 0.0025],
  temple: [0.004, 0.002],
};

/**
 * Demi-cerclées : deux verres de 58 × 40 mm, pont de 16 mm. Le haut est droit, sous la barre qui court d'une tempe à
 * l'autre ; le bas a de grands coins arrondis, et remonte en biais côté nez pour lui laisser la place.
 */
const HALF_HALF = 0.0293; // 58,6 mm le long de la coque : 5,5 cm de large au moins sur le visage élargi, plus courbé
const HALF_TOP = 0.029;
const half: GlassesSpec = {
  lenses: [
    {
      s0: 0.008 + HALF_HALF,
      half: HALF_HALF,
      top: (u) => HALF_TOP - 0.002 * u * u,
      bottom: (u) => HALF_TOP - 0.04 + corner(u, HALF_HALF, 0.013) + 0.011 * sstep(-0.2, -1, u),
    },
  ],
  shellA: [0.1, 0.13],
  tilt: (8 * Math.PI) / 180,
  rim: 'top',
  rimSection: [0.0028, 0.0024],
  temple: [0.0036, 0.0018],
};

/** Rondes : verres de 46 mm de diamètre centrés sur les yeux, cercle de métal de 1,6 mm, pont en arc. */
const ROUND_R = 0.023;
const round: GlassesSpec = {
  lenses: [
    {
      s0: 0.033,
      half: ROUND_R,
      top: (u) => EYE_Y + ROUND_R * Math.sqrt(Math.max(0, 1 - u * u)),
      bottom: (u) => EYE_Y - ROUND_R * Math.sqrt(Math.max(0, 1 - u * u)),
    },
  ],
  shellA: [0.12, 0.16],
  tilt: (6 * Math.PI) / 180,
  rim: 'full',
  rimSection: [0.0016, 0.0016],
  temple: [0.0016, 0.0016],
  bridgeY: 0.026,
};

export const GLASSES_SPECS: Record<GlassesModel, GlassesSpec> = { shield, half, round };

/* ---------- Coque ---------- */

interface Shell {
  A: number;
  B: number;
  Z0: number;
  tilt: number;
}

/** Angle sur l'ellipse pour une longueur d'arc `s` depuis le milieu. */
function phiAt(sh: Shell, s: number): number {
  const sign = Math.sign(s);
  let left = Math.abs(s);
  let phi = 0;
  const dphi = 0.002;
  while (left > 0) {
    const ds = Math.hypot(sh.A * Math.cos(phi), sh.B * Math.sin(phi)) * dphi;
    if (ds >= left) return sign * (phi + (dphi * left) / ds);
    left -= ds;
    phi += dphi;
  }
  return sign * phi;
}

/** Point de la coque en (s, y), décalé de `off` le long de sa normale (positif vers l'avant). */
function shellPoint(sh: Shell, s: number, y: number, off = 0): V3 {
  const phi = phiAt(sh, s);
  const nx = Math.sin(phi) / sh.A;
  const nz = Math.cos(phi) / sh.B;
  const l = Math.hypot(nx, nz);
  const z0 = sh.Z0 + (y - EYE_Y) * Math.tan(sh.tilt);
  return [sh.A * Math.sin(phi) + (off * nx) / l, y, z0 + sh.B * Math.cos(phi) + (off * nz) / l];
}

/** Les verres des deux côtés : ceux de la spec, et leur miroir (sauf un écran centré). */
function allLenses(spec: GlassesSpec): Lens[] {
  const out: Lens[] = [];
  for (const l of spec.lenses) {
    out.push(l);
    if (l.s0 !== 0) out.push({ s0: -l.s0, half: l.half, top: (u) => l.top(-u), bottom: (u) => l.bottom(-u) });
  }
  return out;
}

/** Jour voulu entre le verre et la peau : 3 mm, 1 mm près du nez. */
const clearance = (x: number) => (Math.abs(x) < 0.012 ? 0.001 : 0.003) + 0.0003;

/** La coque la moins saillante qui laisse partout le jour voulu derrière les verres. */
function fitShell(spec: GlassesSpec, sdf: Sdf): Shell {
  const lenses = allLenses(spec);
  const fits = (sh: Shell) => {
    for (const l of lenses)
      for (let i = 0; i <= 24; i++) {
        const u = -1 + (2 * i) / 24;
        for (let k = 0; k <= 6; k++) {
          const y = l.bottom(u) + ((l.top(u) - l.bottom(u)) * k) / 6;
          const p = shellPoint(sh, l.s0 + u * l.half, y, -LENS_T / 2);
          if (sdf(...p) < clearance(p[0])) return false;
        }
      }
    return true;
  };
  // Largeur et centre de la coque essayés ; pour chacun, la plus petite profondeur qui passe (par dichotomie). On garde
  // la coque dont l'avant est le plus près du visage : un verre de sport est plus courbé devant qu'une ellipse autour de la tête.
  const found: Shell[] = [];
  for (let A = spec.shellA[0]; A <= spec.shellA[1] + 1e-9; A += 0.002)
    for (let Z0 = 0.02; Z0 <= 0.065 + 1e-9; Z0 += 0.005) {
      let lo = 0.03;
      let hi = 0.14;
      if (!fits({ A, B: hi, Z0, tilt: spec.tilt })) continue;
      while (hi - lo > 0.0003) {
        const B = (lo + hi) / 2;
        if (fits({ A, B, Z0, tilt: spec.tilt })) hi = B;
        else lo = B;
      }
      found.push({ A, B: hi, Z0, tilt: spec.tilt });
    }
  // Parmi celles qui avancent à 2 mm près du minimum, la plus étroite : elle enveloppe le mieux vers les tempes.
  const front = Math.min(...found.map((s) => s.Z0 + s.B));
  return found.filter((s) => s.Z0 + s.B <= front + 0.002).reduce((m, s) => (s.A < m.A ? s : m));
}

/* ---------- Maillage ---------- */

/** Accumule des triangles du repère de la tête et les verse dans le maillage du personnage, normales comprises. */
class Sheet {
  readonly verts: { p: V3; n: V3 }[] = [];
  readonly tris: number[] = [];

  add(p: V3, n: V3): number {
    this.verts.push({ p, n });
    return this.verts.length - 1;
  }

  /** Triangle orienté selon les normales de ses sommets. */
  tri(a: number, b: number, c: number) {
    const [pa, pb, pc] = [a, b, c].map((i) => new Vector3(...this.verts[i]!.p));
    const n = pb!.clone().sub(pa!).cross(pc!.clone().sub(pa!));
    const want = new Vector3(...this.verts[a]!.n).add(new Vector3(...this.verts[b]!.n)).add(new Vector3(...this.verts[c]!.n));
    if (n.dot(want) >= 0) this.tris.push(a, b, c);
    else this.tris.push(a, c, b);
  }

  flush(b: MeshBuilder, F: Frame, region: number, skin: Skin) {
    const dir = (n: V3) => F.left.clone().multiplyScalar(n[0]).addScaledVector(F.axis, n[1]).addScaledVector(F.face, n[2]).normalize();
    b.addMesh(
      this.verts.map((v) => ({ p: toWorld(F, v.p), n: dir(v.n), region, skin })),
      this.tris,
    );
  }
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Un verre : faces avant et arrière sur la coque, tranche autour. Grille (u, t) : u en travers, t du bas vers le haut. */
function lensMesh(sheet: Sheet, sh: Shell, l: Lens, nu: number, nt: number) {
  // Colonnes resserrées vers les bouts, où le contour tourne.
  const us = Array.from({ length: nu + 1 }, (_, i) => -Math.cos((Math.PI * i) / nu));
  const at = (u: number, t: number, off: number) => shellPoint(sh, l.s0 + u * l.half, l.bottom(u) + (l.top(u) - l.bottom(u)) * t, off);
  const normal = (u: number, t: number): V3 => {
    const e = 1e-4;
    const du = sub(shellPoint(sh, l.s0 + (u + e) * l.half, 0, 0), shellPoint(sh, l.s0 + (u - e) * l.half, 0, 0));
    const n = norm(cross(du, [0, 1, 0]));
    // Vers l'avant de la coque (z > 0 au milieu), légèrement relevé par l'inclinaison.
    void t;
    const f = n[2] < 0 ? ([-n[0], -n[1], -n[2]] as V3) : n;
    return norm([f[0], f[1] - Math.tan(sh.tilt) * f[2], f[2]]);
  };
  const grid = (off: number, sign: 1 | -1) =>
    us.map((u) =>
      Array.from({ length: nt + 1 }, (_, j) => {
        const n = normal(u, j / nt);
        return sheet.add(at(u, j / nt, off), [n[0] * sign, n[1] * sign, n[2] * sign]);
      }),
    );
  const front = grid(LENS_T / 2, 1);
  const back = grid(-LENS_T / 2, -1);
  for (const g of [front, back])
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nt; j++) {
        sheet.tri(g[i]![j]!, g[i + 1]![j]!, g[i + 1]![j + 1]!);
        sheet.tri(g[i]![j]!, g[i + 1]![j + 1]!, g[i]![j + 1]!);
      }
  // Tranche : le tour du contour (bas, bout, haut, bout), une bande entre les deux faces.
  const ring: [number, number][] = [
    ...us.map((_, i) => [i, 0] as [number, number]),
    ...Array.from({ length: nt - 1 }, (_, j) => [nu, j + 1] as [number, number]),
    ...us.map((_, i) => [nu - i, nt] as [number, number]),
    ...Array.from({ length: nt - 1 }, (_, j) => [0, nt - 1 - j] as [number, number]),
  ];
  const mid = at(0, 0.5, 0);
  const edge = ring.map(([i, j]) => {
    const p = at(us[i]!, j / nt, 0);
    const n = norm(sub(p, mid));
    return [sheet.add(at(us[i]!, j / nt, LENS_T / 2), n), sheet.add(at(us[i]!, j / nt, -LENS_T / 2), n)] as const;
  });
  for (let k = 0; k < edge.length; k++) {
    const [a, b] = edge[k]!;
    const [c, d] = edge[(k + 1) % edge.length]!;
    sheet.tri(a, c, d);
    sheet.tri(a, d, b);
  }
}

/** Pousse un point hors de la tête jusqu'à la distance voulue, le long de la pente de la distance. */
function pushOut(sdf: Sdf, p: V3, want: number): V3 {
  const q: V3 = [...p];
  const e = 1e-4;
  for (let i = 0; i < 40; i++) {
    const d = sdf(...q);
    if (Math.abs(d - want) < 1e-5) break;
    const g = norm([sdf(q[0] + e, q[1], q[2]) - sdf(q[0] - e, q[1], q[2]), sdf(q[0], q[1] + e, q[2]) - sdf(q[0], q[1] - e, q[2]), sdf(q[0], q[1], q[2] + e) - sdf(q[0], q[1], q[2] - e)]);
    for (let k = 0; k < 3; k++) q[k] = q[k]! + g[k]! * (want - d);
  }
  return q;
}

/** Courbe de Catmull-Rom par des points de contrôle, échantillonnée tous les `step` mètres environ. */
function spline(ctrl: V3[], step: number): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)]!;
    const p1 = ctrl[i]!;
    const p2 = ctrl[i + 1]!;
    const p3 = ctrl[Math.min(ctrl.length - 1, i + 2)]!;
    const n = Math.max(2, Math.ceil(Math.hypot(...sub(p2, p1)) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([0, 1, 2].map((c) => 0.5 * (2 * p1[c]! + (-p0[c]! + p2[c]!) * t + (2 * p0[c]! - 5 * p1[c]! + 4 * p2[c]! - p3[c]!) * t2 + (-p0[c]! + 3 * p1[c]! - 3 * p2[c]! + p3[c]!) * t3)) as V3);
    }
  }
  out.push(ctrl[ctrl.length - 1]!);
  return out;
}

export interface GlassesResult {
  tris: number;
  /** Le haut du bord des verres (monde), tous les 2 mm. */
  lensTop: Vector3[];
  /** L'axe de la monture (monde), tous les millimètres environ. */
  rimLine: Vector3[];
  /** Où chaque branche s'appuie sur le haut de l'oreille (monde). */
  earRests: Vector3[];
}

/** Construit une paire de lunettes dans `b`, sur les zones de son modèle. `sdf` : la tête (peau et cheveux) en repère local. */
export function buildGlasses(b: MeshBuilder, F: Frame, sdf: Sdf, headBone: number, model: GlassesModel): GlassesResult {
  const spec = GLASSES_SPECS[model];
  const regions = GLASSES_REGIONS[model];
  const lensRegion = REGION[regions.lens];
  const frameRegion = REGION[regions.frame];
  const skin: Skin = { joints: [headBone], weights: [1] };
  const skinFn = () => skin;
  const before = b.triangleCount;
  const sh = fitShell(spec, sdf);
  const lenses = allLenses(spec);
  const K = HEAD_SCALE;

  // Verres.
  const glass = new Sheet();
  const wide = lenses.length === 1;
  // Sur la coque, une colonne du verre est droite (verticale inclinée) : deux rangées suffisent ; le contour veut des colonnes.
  for (const l of lenses) lensMesh(glass, sh, l, wide ? 32 : 16, 2);
  glass.flush(b, F, lensRegion, skin);

  const W = (p: V3) => toWorld(F, p);
  const lensTop: Vector3[] = [];
  for (const l of lenses) for (let s = -l.half; s <= l.half + 1e-9; s += 0.002) lensTop.push(W(shellPoint(sh, l.s0 + s, l.top(s / l.half), 0)));

  // Monture.
  const [rw, rh] = spec.rimSection;
  const rimLines: V3[][] = [];
  if (spec.rim === 'top') {
    // D'un bout à l'autre, par le haut des verres et le pont.
    const sorted = [...lenses].sort((a, c) => a.s0 - c.s0);
    const line: V3[] = [];
    for (let k = 0; k < sorted.length; k++) {
      const l = sorted[k]!;
      for (let u = -1; u <= 1 + 1e-9; u += 0.02) line.push(shellPoint(sh, l.s0 + u * l.half, l.top(u), 0));
      const next = sorted[k + 1];
      if (next) {
        // Pont : le bord du haut continue au-dessus du nez, un peu relevé.
        const a = l.s0 + l.half;
        const c = next.s0 - next.half;
        const ya = l.top(1);
        const yc = next.top(-1);
        for (let i = 1; i < 10; i++) {
          const t = i / 10;
          line.push(shellPoint(sh, a + (c - a) * t, ya + (yc - ya) * t + 0.002 * Math.sin(Math.PI * t), 0));
        }
      }
    }
    rimLines.push(line);
  } else {
    for (const l of lenses) {
      const line: V3[] = [];
      for (let i = 0; i < 48; i++) {
        const th = (2 * Math.PI * i) / 48;
        const u = Math.cos(th);
        const y = th < Math.PI ? l.top(u) : l.bottom(u);
        line.push(shellPoint(sh, l.s0 + u * l.half, y, 0));
      }
      rimLines.push(line);
    }
    // Pont en arc, du haut intérieur d'un verre à l'autre.
    const [r, l] = [...lenses].sort((a, c) => a.s0 - c.s0);
    const ua = 0.75;
    const a = shellPoint(sh, r!.s0 + ua * r!.half, r!.top(ua), 0);
    const c = shellPoint(sh, l!.s0 - ua * l!.half, l!.top(-ua), 0);
    const bridge: V3[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const s = r!.s0 + ua * r!.half + (l!.s0 - ua * l!.half - (r!.s0 + ua * r!.half)) * t;
      const y = a[1] + (c[1] - a[1]) * t + ((spec.bridgeY ?? a[1]) - (a[1] + c[1]) / 2) * Math.sin(Math.PI * t);
      bridge.push(shellPoint(sh, s, y, 0.0005));
    }
    rimLines.push(bridge);
  }
  const rimLine: Vector3[] = [];
  for (const [i, line] of rimLines.entries()) {
    const closed = spec.rim === 'full' && i < lenses.length;
    const pts = line.map(W);
    const path = closed ? loop(pts, 0.002) : polyline(pts, 0.002);
    for (let s = 0; s <= path.length; s += 0.001) {
      const p = new Vector3();
      path.at(s, p, new Vector3());
      rimLine.push(p);
    }
    const front = W(shellPoint(sh, 0, EYE_Y, 1)).sub(W(shellPoint(sh, 0, EYE_Y, 0))).normalize();
    b.sweep({
      path,
      ds: closed ? path.length / 24 : 0.004,
      radial: 6,
      front,
      section: (s, th) => {
        const k = closed ? 1 : roundEnds(s, 0, path.length, Math.min(rw, rh));
        return oval(th, (rw / 2) * K * k, (rw / 2) * K * k, (rh / 2) * K * k, (rh / 2) * K * k, 2);
      },
      region: frameRegion,
      skin: skinFn,
      ...(closed ? {} : { capStart: 'pole' as const, capEnd: 'pole' as const }),
    });
  }

  // Plaquettes : du bord intérieur des verres vers les flancs du nez, arrêtées à un demi-millimètre de la peau.
  for (const side of [1, -1]) {
    const own = lenses.find((l) => Math.sign(l.s0) === side);
    const s = wide || !own ? side * 0.0105 : own.s0 - side * own.half * 0.85;
    const y = wide ? -0.001 : EYE_Y - 0.006;
    const start = shellPoint(sh, s, y, -LENS_T / 2);
    const padR = 0.0022;
    const end = pushOut(sdf, [start[0] - side * 0.004, start[1] - 0.004, start[2] - 0.006], padR + 0.0006);
    const path = polyline([W(start), W(end)], 0);
    b.sweep({
      path,
      ds: 0.002,
      radial: 6,
      front: F.left.clone().multiplyScalar(side),
      section: (ss, th) => {
        const r = (0.0012 + (padR - 0.0012) * Math.min(1, ss / path.length)) * K * roundEnds(ss, 0, path.length, 0, padR * K);
        return oval(th, r, r, r * 1.4, r * 1.4);
      },
      region: frameRegion,
      skin: skinFn,
      capStart: 'pole',
      capEnd: 'pole',
    });
  }

  // Branches : du bout de la monture, sous le casque, sur le haut de l'oreille, puis derrière elle.
  const [th, tw] = spec.temple;
  const earRests: Vector3[] = [];
  const outer = lenses.reduce((m, l) => (l.s0 + l.half > m.s0 + m.half ? l : m));
  for (const side of [1, -1]) {
    const sEnd = side * (outer.s0 + outer.half);
    // Le verre de ce côté : son bout extérieur est en u = side (le miroir inverse u).
    const lensFor = lenses.find((l) => l.s0 === side * outer.s0)!;
    const yHinge = spec.rim === 'full' ? EYE_Y + 0.006 : lensFor.top(side) - th / 2;
    const hinge = shellPoint(sh, sEnd - side * 0.002, yHinge, -LENS_T / 2 - tw / 2);
    const clear = th / 2 + 0.0008;
    const rest = pushOut(sdf, [side * 0.072, 0.026, -0.011], clear);
    const ctrl: V3[] = [
      hinge,
      pushOut(sdf, [side * 0.07, (hinge[1] + rest[1]) / 2, 0.035], clear),
      pushOut(sdf, [side * 0.074, 0.026, 0.012], clear),
      rest,
      pushOut(sdf, [side * 0.07, 0.014, -0.03], clear),
    ];
    // Entre les points de contrôle, la courbe ne doit pas rentrer dans la tête : les points trop près en sont repoussés.
    const pts = spline(ctrl, 0.002).map((p, i) => (i > 0 && sdf(...p) < clear ? pushOut(sdf, p, clear) : p));
    earRests.push(W(rest));
    const path = polyline(pts.map(W), 0.004);
    b.sweep({
      path,
      ds: 0.007,
      radial: 6,
      front: F.axis,
      section: (ss, a) => {
        const k = roundEnds(ss, 0, path.length, 0, 0.004);
        return oval(a, (th / 2) * K * Math.max(k, 0.4), (th / 2) * K * Math.max(k, 0.4), (tw / 2) * K, (tw / 2) * K, 4);
      },
      region: frameRegion,
      skin: skinFn,
      capStart: 'pole',
      capEnd: 'pole',
    });
  }

  return { tris: b.triangleCount - before, lensTop, rimLine, earRests };
}
