/**
 * La chaussure de vélo de route (sans marque), d'après de vraies chaussures de course : talon enveloppé d'une coque à la
 * couleur du maillot, col rembourré, gorge ouverte sur une languette noire que les câbles traversent, deux grosses
 * molettes, empeigne perforée d'un seul tenant, semelle carbone fine qui remonte sous le bout. La forme (lignes de
 * profil, surface) est dans `road-shoe-last.ts`.
 */
import { BoxGeometry, CatmullRomCurve3, CircleGeometry, CylinderGeometry, Matrix3, Matrix4, Quaternion, TubeGeometry, Vector3, type BufferGeometry } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { MeshBuilder, smooth, type Skin } from './mesh.ts';
import { at, axis, lifted, normal, ROAD_SHOE_LENGTH, ROAD_SOLE, soleSection, soleTop, STATIONS, upper } from './road-shoe-last.ts';

export { ROAD_SHOE_LENGTH, ROAD_SOLE };

/** Épaisseur de la cale, sous la semelle. */
export const CLEAT_DEPTH = 0.009;
/** L'avant-pied (axe de la pédale), en part de la longueur depuis le talon. */
export const ROAD_SHOE_BALL = 0.68;
/** Abscisse de l'avant-pied (axe de la pédale) dans le repère de la chaussure. */
export const ROAD_SHOE_BALL_X = at(ROAD_SHOE_BALL);

const HALF = Math.PI / 2;

/** L'ouverture de la cheville : de `t` à `t`, et jusqu'où elle descend sur les flancs (angle depuis le dessus). */
const OPENING = [0.07, 0.385] as const;
const OPENING_PHI = 0.92;
function openingPhi(t: number): number {
  const u = (2 * t - OPENING[0] - OPENING[1]) / (OPENING[1] - OPENING[0]);
  return Math.abs(u) >= 1 ? 0 : OPENING_PHI * Math.sqrt(1 - Math.abs(u) ** 2.4);
}

interface Vertex {
  p: Vector3;
  n: Vector3;
  region: number;
}

/** Une pièce à assembler : ses sommets et ses triangles. */
class Part {
  vertices: Vertex[] = [];
  indices: number[] = [];

  /**
   * Une nappe tendue entre des rangées de points de même longueur. Les normales sont moyennées sur la nappe et tournées
   * vers `outward`.
   */
  grid(rows: Vector3[][], region: number, outward: (p: Vector3) => Vector3): this {
    const cols = rows[0]!.length;
    const ps = rows.flat();
    const tris: [number, number, number][] = [];
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let j = 0; j + 1 < cols; j++) {
        const a = i * cols + j;
        tris.push([a, a + cols, a + 1], [a + 1, a + cols, a + cols + 1]);
      }
    }
    const faceNormal = ([a, b, c]: [number, number, number]) => ps[b]!.clone().sub(ps[a]!).cross(ps[c]!.clone().sub(ps[a]!));
    let turn = 0;
    for (const tri of tris) turn += faceNormal(tri).dot(outward(ps[tri[0]]!));
    if (turn < 0) for (const tri of tris) tri.reverse();
    const normals = ps.map(() => new Vector3());
    const kept = tris.filter((tri) => faceNormal(tri).lengthSq() > 1e-18);
    for (const tri of kept) {
      const n = faceNormal(tri);
      for (const v of tri) normals[v]!.add(n);
    }
    const base = this.vertices.length;
    ps.forEach((p, i) => this.vertices.push({ p, n: normals[i]!.lengthSq() ? normals[i]!.normalize() : outward(p).normalize(), region }));
    for (const tri of kept) this.indices.push(...tri.map((v) => v + base));
    return this;
  }

  /** Un solide de three.js, à facettes. */
  solid(geometry: BufferGeometry, region: number, matrix: Matrix4 = new Matrix4()): this {
    const g = geometry.toNonIndexed().applyMatrix4(matrix);
    const a = g.getAttribute('position').array;
    for (let i = 0; i < a.length; i += 9) {
      const [p, q, r] = [0, 3, 6].map((o) => new Vector3(a[i + o]!, a[i + o + 1]!, a[i + o + 2]!)) as [Vector3, Vector3, Vector3];
      const n = q.clone().sub(p).cross(r.clone().sub(p)).normalize();
      for (const v of [p, q, r]) {
        this.indices.push(this.vertices.length);
        this.vertices.push({ p: v, n, region });
      }
    }
    return this;
  }

  /** Un fil ou un boudin le long de `points`. */
  cord(points: Vector3[], radius: number, region: number, segments: number, radial = 4, closed = false): this {
    const g = new TubeGeometry(new CatmullRomCurve3(points, closed), segments, radius, radial, closed);
    const P = g.getAttribute('position');
    const N = g.getAttribute('normal');
    const base = this.vertices.length;
    for (let i = 0; i < P.count; i++) this.vertices.push({ p: new Vector3().fromBufferAttribute(P, i), n: new Vector3().fromBufferAttribute(N, i), region });
    this.indices.push(...Array.from(g.getIndex()!.array, (v) => v + base));
    return this;
  }
}

/** La gorge : de combien la tige reste ouverte sur le dessus, devant la cheville, jusque vers l'avant-pied. */
const THROAT = [0.24, 0.69] as const;
const throatPhi = flowing([[0.24, 0], [0.31, 0.32], [0.4, 0.42], [0.5, 0.33], [0.6, 0.22], [0.66, 0.1], [0.69, 0]]);
const gap = (t: number) => Math.max(openingPhi(t), t > THROAT[0] && t < THROAT[1] ? throatPhi(t) : 0);
const spaced = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
/** Profondeur de la languette sous le bord de la gorge. */
const TONGUE = -0.004;

/** Les deux flancs de la tige, de l'ouverture à la semelle : ils se rejoignent sur le dessus là où elle est fermée. */
function body(part: Part, outer: 1 | -1) {
  const stations = [...new Set([...STATIONS, ...OPENING, OPENING[0] + 0.004, OPENING[0] + 0.012, OPENING[1] - 0.004, ...spaced(...THROAT, 12)])].sort((a, b) => a - b);
  const around = 11;
  for (const side of [1, -1] as const) {
    const rows = stations.map((t) => Array.from({ length: around + 1 }, (_, j) => upper(t, side * (gap(t) + (HALF - gap(t)) * (j / around)), outer)));
    const base = part.vertices.length;
    part.grid(rows, REGION.shoe, (p) => new Vector3(0, p.y - 0.035, p.z || side * 0.001));
    stations.forEach((t, i) => {
      for (let j = 0; j <= around; j++) part.vertices[base + i * (around + 1) + j]!.n = normal(t, side * (gap(t) + (HALF - gap(t)) * (j / around)), outer);
    });
  }
}

/** La doublure sous l'ouverture, le col rembourré, la languette noire au fond de la gorge et les lèvres qui la bordent. */
function collar(part: Part, outer: 1 | -1) {
  const [a, b] = OPENING;
  const ts = Array.from({ length: 17 }, (_, i) => a + (b - a) * (0.5 - 0.5 * Math.cos((Math.PI * i) / 16)));
  const floor = (t: number) => new Vector3(at(t), 0.034, axis(t, outer));
  for (const side of [1, -1] as const) {
    const rows = ts.map((t) => {
      const rim = upper(t, side * gap(t), outer);
      const wall = rim.clone().lerp(floor(t), 0.16).setY(rim.y - 0.008);
      const low = floor(t).lerp(wall, 0.72).setY(0.042);
      return [rim, wall, low, floor(t)];
    });
    // La doublure regarde vers l'intérieur et le haut : vers l'œil qui plonge dans la chaussure.
    part.grid(rows, REGION.sole, (p) => new Vector3(0, 0.05, -p.z));
    part.cord(spaced(0.33, THROAT[1], 12).map((t) => upper(t, side * gap(t), outer)), 0.0023, REGION.shoe, 18, 5);
  }
  const wall = spaced(-1, 1, 8).map((v) => {
    const phi = v * HALF;
    return [upper(0.4, phi, outer), new Vector3(at(0.4), soleTop(0.4), axis(0.4, outer))];
  });
  part.grid(wall, REGION.sole, () => new Vector3(-1, 0.2, 0));
  const bed = spaced(0.35, THROAT[1], 12).map((t) => spaced(-1, 1, 4).map((v) => lifted(t, v * (gap(t) + 0.03), TONGUE, outer)));
  part.grid(bed, REGION.carbon, (p) => new Vector3(0, p.y, p.z * 0.2));
  // Le col : épais derrière la cheville, il file jusqu'aux lèvres de la gorge.
  const rim = [...[...ts].reverse().filter((t) => t < 0.34).map((t) => upper(t, gap(t), outer)), ...ts.filter((t) => t > a && t < 0.34).map((t) => upper(t, -gap(t), outer))];
  part.cord(rim.map((p) => p.add(new Vector3(0, -0.001, 0))), 0.0046, REGION.sole, 30, 6);
  // La languette, noire et matelassée, qui remonte devant la cheville.
  const flap = [0, 0.35, 0.7, 1].map((k) => {
    const t = 0.41 - 0.07 * k;
    const half = 0.022 * (1 - 0.2 * k * k);
    const y = upper(0.41, 0, outer).y - 0.005 + 0.0045 * k;
    return [-1, -0.6, 0, 0.6, 1].map((v) => new Vector3(at(t), y - 0.006 * v * v, v * half));
  });
  part.grid(flap, REGION.carbon, () => new Vector3(-0.3, 1, 0));
  const lip = flap[flap.length - 1]!;
  part.cord(lip, 0.003, REGION.carbon, 10, 5);
}

/** La semelle, d'un seul balayage, fermée aux deux bouts. */
function sole(part: Part, outer: 1 | -1) {
  part.grid(STATIONS.map((t) => soleSection(t, outer)), REGION.sole, (p) => new Vector3(0, p.y - soleTop(p.x / ROAD_SHOE_LENGTH + 0.5) + 0.002, p.z));
}

/** Contour lisse passant par les clés `[t, angle]` (Catmull-Rom) : `keys` marquerait un palier à chacune. */
function flowing(list: [number, number][]): (t: number) => number {
  return (t) => {
    const i = Math.max(1, list.findIndex(([x]) => x >= t));
    if (t <= list[0]![0]) return list[0]![1];
    if (t >= list[list.length - 1]![0]) return list[list.length - 1]![1];
    const [p0, p1, p2, p3] = [i - 2, i - 1, i, i + 1].map((k) => list[Math.max(0, Math.min(list.length - 1, k))]!) as [[number, number], [number, number], [number, number], [number, number]];
    const h = p2[0] - p1[0];
    const u = (t - p1[0]) / h;
    const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0] || h)) * h;
    const m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0] || h)) * h;
    return (2 * u ** 3 - 3 * u ** 2 + 1) * p1[1] + (u ** 3 - 2 * u ** 2 + u) * m1 + (-2 * u ** 3 + 3 * u ** 2) * p2[1] + (u ** 3 - u ** 2) * m2;
  };
}

/**
 * Une pièce rapportée en relief, entre les angles `from(t)` et `to(t)` (comptés depuis le dessus, signés) : son dessus à
 * `height` de la tige, et un chanfrein qui redescend tout autour. Dessus et chanfreins sont des nappes séparées : l'arête
 * reste vive et accroche la lumière.
 */
function raised(part: Part, region: number, outer: 1 | -1, t0: number, t1: number, from: (t: number) => number, to: (t: number) => number, height: number, along = 20, across = 4, closedStart = false) {
  const ts = Array.from({ length: along + 1 }, (_, i) => t0 + ((t1 - t0) * i) / along);
  const phis = (t: number, grow: number) => Array.from({ length: across + 1 }, (_, j) => Math.max(-HALF, Math.min(HALF, from(t) - grow + ((to(t) - from(t) + 2 * grow) * j) / across)));
  const outward = (p: Vector3) => new Vector3(0, p.y - 0.035, p.z);
  const rise = (t: number) => 0.0003 + (height - 0.0003) * smooth(0, 0.035, closedStart ? t1 - t : Math.min(t - t0, t1 - t));
  const top = ts.map((t) => phis(t, 0).map((phi) => lifted(t, phi, rise(t), outer)));
  part.grid(top, region, outward);
  // Le pied du chanfrein : un peu plus large que le dessus.
  const foot = (t: number, phi: number) => lifted(t, Math.max(-HALF, Math.min(HALF, phi)), 0.0002, outer);
  for (const edge of [0, across]) {
    part.grid(ts.map((t, i) => [top[i]![edge]!, foot(t, edge ? to(t) + 0.07 : from(t) - 0.07)]), region, outward);
  }
}

/** Une petite pastille posée à plat sur la tige. */
function disc(part: Part, t: number, phi: number, radius: number, region: number, outer: 1 | -1) {
  const n = normal(t, phi, outer);
  const m = new Matrix4().compose(lifted(t, phi, 0.0006, outer), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), n), new Vector3(1, 1, 1));
  part.solid(new CircleGeometry(radius, 6).rotateX(-Math.PI / 2), region, m);
}

/** Coque de talon à la couleur du maillot, marque du flanc et semis de perforations : l'avant reste d'un tenant. */
function overlays(part: Part, outer: 1 | -1) {
  part.cord(spaced(0, 0.034, 8).map((t) => lifted(t, 0, 0.001, outer)), 0.0032, REGION.carbon, 10, 5);
  for (const side of [1, -1] as const) {
    const between = (from: (t: number) => number, to: (t: number) => number) =>
      [(t: number) => Math.min(side * from(t), side * to(t)), (t: number) => Math.max(side * from(t), side * to(t))] as const;
    const high = flowing([[0.001, 0], [0.012, 0.03], [0.05, 0.3], [0.1, 1.02], [0.17, 1.25], [0.21, 1.42], [0.26, HALF - 0.002]]);
    raised(part, REGION.jersey, outer, 0.001, 0.26, ...between(high, () => HALF), 0.0034, 18, 4, true);
    // La marque sur le flanc : les petits carrés penchés du tube diagonal du vélo, de plus en plus petits vers l'avant.
    for (let k = 0; k < 5; k++) {
      const t = 0.285 + 0.047 * k + 0.001 * k * k;
      const size = 1 - 0.11 * k;
      const rows = [0, 1].map((u) => [0, 1].map((v) => lifted(t + size * (0.028 * v + 0.012 * u), side * (1.49 - 0.008 * k - size * 0.15 * u), 0.0008, outer)));
      part.grid(rows, REGION.jersey, (p) => new Vector3(0, p.y - 0.035, p.z || side * 0.001));
    }
    // Perforations fines, en quinconce, sur le flanc de l'avant-pied.
    for (const [row, phi] of [0.4, 0.56, 0.72, 0.88, 1.04].entries()) {
      for (let k = 0; k < 8; k++) disc(part, 0.685 + 0.023 * k + (row % 2) * 0.0115, side * phi, 0.0013, REGION.sole, outer);
    }
  }
}

/** Les câbles en travers de la gorge, leurs passants, et les deux grosses molettes du côté extérieur. */
function fastening(part: Part, outer: 1 | -1) {
  /** Un point du câble qui enjambe la gorge : d'un passant à l'autre, au-dessus des lèvres. */
  const cable = (t0: number, t1: number) =>
    spaced(0, 1, 8).map((k) => {
      const t = t0 + (t1 - t0) * k;
      return lifted(t, outer * (gap(t) + 0.2) * (2 * k - 1), 0.0034, outer);
    });
  const lying = (t: number, phi: number, h: number) =>
    new Matrix4().compose(lifted(t, phi, h, outer), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), normal(t, phi, outer)), new Vector3(1, 1, 1));
  for (const [t0, t1] of [[0.4, 0.46], [0.485, 0.53], [0.575, 0.625]] as const) {
    part.cord(cable(t0, t1), 0.0011, REGION.steel, 14, 4);
    part.solid(new BoxGeometry(0.009, 0.004, 0.005), REGION.carbon, lying(t0, -outer * (gap(t0) + 0.2), 0.0018));
  }

  for (const [t, phi, to] of [[0.45, 1.02, [0.4, 0.485]], [0.605, 0.82, [0.575, 0.625]]] as const) {
    const q = outer * phi;
    const m = lying(t, q, 0.0012);
    const stack = (top: number, bottom: number, height: number, y: number, sides: number, region: number) =>
      part.solid(new CylinderGeometry(top, bottom, height, sides).translate(0, y, 0), region, m);
    stack(0.0158, 0.0178, 0.003, 0.0012, 16, REGION.shoe);
    stack(0.0144, 0.015, 0.0022, 0.0035, 16, REGION.carbon);
    // La molette crantée : peu de facettes, qui accrochent la lumière.
    stack(0.0124, 0.0132, 0.0062, 0.0075, 16, REGION.alloy);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      part.solid(new BoxGeometry(0.0026, 0.0058, 0.0034).translate(0.0133, 0.0074, 0).applyMatrix4(new Matrix4().makeRotationY(a)), REGION.alloy, m);
    }
    stack(0.0112, 0.0126, 0.0018, 0.0114, 16, REGION.shoe);
    part.solid(new BoxGeometry(0.017, 0.0022, 0.0046).applyMatrix4(new Matrix4().makeRotationY(0.6)).translate(0, 0.0129, 0), REGION.carbon, m);
    stack(0.0034, 0.0038, 0.0014, 0.0143, 10, REGION.jersey);
    for (const end of to) {
      const side = outer * (gap(end) + 0.2);
      part.cord([lifted(t, q, 0.0072, outer), lifted((t + end) / 2, (q + side) / 2, 0.0054, outer), lifted(end, side, 0.0034, outer)], 0.0011, REGION.steel, 8, 4);
      part.solid(new BoxGeometry(0.008, 0.004, 0.0045), REGION.carbon, lying(end, side, 0.0018));
    }
  }
}

/** La cale sous l'avant-pied et la talonnette. */
function cleat(part: Part) {
  const m = new Matrix4().compose(new Vector3(ROAD_SHOE_BALL_X + 0.006, -CLEAT_DEPTH / 2, 0), new Quaternion(), new Vector3(1.05, 1, 0.85));
  part.solid(new CylinderGeometry(0.029, 0.031, CLEAT_DEPTH, 3), REGION.carbon, m);
  part.solid(new CylinderGeometry(0.013, 0.015, 0.0025, 8), REGION.carbon, new Matrix4().makeTranslation(at(0.09), 0.0008, 0));
}

/**
 * Ajoute une chaussure à `b`, chaque sommet placé par `matrix` (sans miroir : il retournerait les faces) ; `outer` : signe
 * de `z` du côté extérieur du pied, où vont les molettes.
 */
export function addRoadShoe(b: MeshBuilder, matrix: Matrix4, skin: Skin, outer: 1 | -1): void {
  const part = new Part();
  body(part, outer);
  collar(part, outer);
  sole(part, outer);
  overlays(part, outer);
  fastening(part, outer);
  cleat(part);
  const nm = new Matrix3().getNormalMatrix(matrix);
  b.addMesh(
    part.vertices.map(({ p, n, region }) => ({ p: p.clone().applyMatrix4(matrix), n: n.clone().applyMatrix3(nm).normalize(), region, skin })),
    part.indices,
  );
}
