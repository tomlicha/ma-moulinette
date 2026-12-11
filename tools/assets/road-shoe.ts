/**
 * La chaussure de vélo de route (silhouette d'une chaussure de route d'aujourd'hui, sans marque) : longue et basse, flancs
 * presque droits, arête nette entre le flanc et le dessus, ligne du dessus qui descend droit du col au bout, bout bas et
 * émoussé. Semelle fine qui remonte en coque au talon ; languette en relief ; passants sur le cou-de-pied
 * où court le câble de la molette, posée près du col côté extérieur ; couture du bout ; talonnette ; cale sous
 * l'avant-pied.
 *
 * Repère : talon à `x = -L/2`, pointe vers +x, dessous de la semelle à `y = 0` (la cale seule passe dessous), `z` vers le
 * côté indiqué par `outer` pour l'extérieur du pied.
 */
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, Matrix3, Matrix4, Quaternion, TubeGeometry, Vector3, type BufferGeometry } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { keys, MeshBuilder, oval, polyline, roundEnds, type Skin } from './mesh.ts';

/** Longueur hors tout (pointure 43). */
export const ROAD_SHOE_LENGTH = 0.28;
const L = ROAD_SHOE_LENGTH;
/** Épaisseur de la semelle. */
export const ROAD_SOLE = 0.007;
/** Épaisseur de la cale, sous la semelle. */
export const CLEAT_DEPTH = 0.009;
/** L'avant-pied (axe de la pédale), en part de la longueur depuis le talon. */
export const ROAD_SHOE_BALL = 0.68;
const x = (t: number) => (t - 0.5) * L;
/** Abscisse de l'avant-pied (axe de la pédale) dans le repère de la chaussure. */
export const ROAD_SHOE_BALL_X = x(ROAD_SHOE_BALL);

/** La languette, de `t` à `t`, et sa demi-largeur. */
const TONGUE = [0.3, 0.66] as const;
const TONGUE_HALF = 0.013;
/** Les passants du cou-de-pied, de part et d'autre de la languette. */
const LOOPS = [0.43, 0.5, 0.57, 0.64];

/** Dessous de la semelle : talon à peine biseauté, bout légèrement relevé. */
const bottom = keys([[0, 0.005], [0.05, 0], [0.82, 0], [0.94, 0.005], [1, 0.011]]);
/** Haut de la semelle : elle remonte autour du talon et en pare-pierres au bout. */
const soleTop = keys([[0, 0.026], [0.1, 0.022], [0.22, 0.01], [0.36, ROAD_SOLE], [0.86, ROAD_SOLE], [0.96, 0.012], [1, 0.016]]);
/** Haut de la tige : contrefort, col sous la malléole, cou-de-pied, puis une descente droite jusqu'au bout. */
const top = keys([[0, 0.092], [0.05, 0.102], [0.12, 0.1], [0.22, 0.097], [0.3, 0.108], [0.4, 0.106], [0.5, 0.096], [0.62, 0.082], [0.76, 0.067], [0.9, 0.055], [1, 0.048]]);
/** Demi-largeur au bas de la tige. */
const width = keys([[0, 0.034], [0.08, 0.042], [0.2, 0.047], [0.34, 0.047], [0.5, 0.048], [0.7, 0.052], [0.84, 0.05], [0.94, 0.043], [1, 0.034]]);
/** Hauteur de la ligne la plus large : juste au-dessus de la semelle. */
const waist = (t: number) => soleTop(t) + 0.004 + 0.012 * Math.max(0, 1 - t / 0.25); // au talon, la ligne large remonte : coque

const HEEL_ROUND = 0.045;
const TOE_ROUND = 0.05;

/**
 * Section à `t`, angle `th` depuis le dessus : `[hauteur, côté]`, le côté positif vers `-z` (repère de `sweep` : avant
 * = +y, chemin = +x, côté = avant × chemin).
 */
function section(t: number, th: number): [number, number] {
  const k = roundEnds(t * L, 0, L, HEEL_ROUND, TOE_ROUND);
  // Aux deux bouts, la hauteur se referme moins vite que la largeur : un bout émoussé, pas une pointe.
  const kh = k ** (t < 0.5 ? 0.5 : 0.22); // le talon, lui, s'arrondit en coque
  const w = width(t) * k;
  const yc = waist(t);
  if (Math.cos(th) >= 0) {
    const h = (top(t) - yc) * kh;
    const [a, b] = oval(th, h, 0, w, w, 2.8);
    // Flancs pleins qui se resserrent vers un dessus bombé.
    const f = h > 0 ? a / h : 0;
    // Autour de la cheville, le col reste large pour l'envelopper ; devant, le dessus se resserre.
    const taper = 0.12 + 0.2 * Math.min(1, Math.max(0, (t - 0.3) / 0.25));
    return [yc + a, b * (1 - taper * f ** 1.5)];
  }
  // Dessous plat sous le pied, en coque arrondie au talon.
  const flat = Math.min(1, Math.max(0, (t - 0.12) / 0.22));
  const [a, b] = oval(th, 0, (yc - bottom(t)) * kh, w, w, 2.2 + (3 + 5 * k - 2.2) * flat);
  // Rebord de la semelle, en léger débord.
  const lip = 0.0014 * Math.exp(-(((yc + a - soleTop(t)) / 0.0022) ** 2)) * k;
  return [yc + a, b + Math.sign(b) * lip];
}

/** Point de la surface à `t`, `th`, côté `z` réel. */
function surf(t: number, th: number): Vector3 {
  const [a, b] = section(t, th);
  return new Vector3(x(t), a, -b);
}

/** Normale de la surface en `t`, `th` (différences finies), vers l'extérieur. */
function normalAt(t: number, th: number): Vector3 {
  const dt = surf(t + 0.004, th).sub(surf(t - 0.004, th));
  const dth = surf(t, th + 0.01).sub(surf(t, th - 0.01));
  const n = dth.cross(dt).normalize();
  const p = surf(t, th);
  if (n.dot(new Vector3(0, p.y - waist(t), p.z)) < 0) n.negate();
  return n;
}

/** Angle sur la section, du côté `z` de signe `zSign` : `th` positif donne `-z`. */
const sideTh = (th: number, zSign: 1 | -1) => -zSign * th;

/** Limite de la semelle : la moitié basse de la section, sous la ligne la plus large (qui remonte au talon : la coque). */
const SOLE_TH = Math.PI / 2 + 0.02;

function regionAt(_t: number, th: number): number {
  return Math.cos(th) < Math.cos(SOLE_TH) ? REGION.sole : REGION.shoe;
}

/** La tige et la semelle, d'un seul balayage lisse. */
function body(skin: Skin): MeshBuilder {
  const b = new MeshBuilder();
  b.sweep({
    path: polyline([new Vector3(-L / 2, 0, 0), new Vector3(L / 2, 0, 0)]),
    ds: 0.014,
    radial: 32,
    thetaCuts: [SOLE_TH, -SOLE_TH],
    // Sections resserrées aux deux bouts : arrondis du talon et du bout.
    sCuts: [...[0.002, 0.006, 0.012, 0.02].flatMap((d) => [d, L - d])],
    front: new Vector3(0, 1, 0),
    section: (s, th) => section(s / L, th),
    region: (s, th) => regionAt(s / L, th),
    skin: () => skin,
    capStart: 'pole',
    capEnd: 'pole',
  });
  return b;
}

/** La languette : une bande en relief sur le dessus, du col au milieu du pied, balayée à part pour garder ses bords nets. */
function tongue(skin: Skin): MeshBuilder {
  const b = new MeshBuilder();
  const pts = Array.from({ length: 10 }, (_, i) => surf(TONGUE[0] + ((TONGUE[1] - TONGUE[0]) * i) / 9, 0).add(new Vector3(0, -0.0012, 0)));
  const path = polyline(pts, 0.01);
  b.sweep({
    path,
    ds: 0.02,
    radial: 12,
    front: new Vector3(0, 1, 0),
    section: (s, th) => {
      const k = roundEnds(s, 0, path.length, 0.006, 0.012);
      return oval(th, 0.0032 * k, 0.0032 * k, TONGUE_HALF * k, TONGUE_HALF * k, 3.2);
    },
    region: REGION.shoe,
    skin: () => skin,
    capStart: 'pole',
    capEnd: 'pole',
  });
  return b;
}

/** Les pièces rapportées, à facettes : passants, câble, molette, couture du bout, col, cale, talonnette. */
function parts(outer: 1 | -1): { p: Vector3[]; region: number }[] {
  const out: { p: Vector3[]; region: number }[] = [];
  const solid = (geometry: BufferGeometry, region: number, matrix: Matrix4 = new Matrix4()) => {
    const g = geometry.toNonIndexed().applyMatrix4(matrix);
    const a = g.getAttribute('position').array;
    for (let i = 0; i < a.length; i += 9) out.push({ p: [0, 3, 6].map((o) => new Vector3(a[i + o]!, a[i + o + 1]!, a[i + o + 2]!)), region });
  };
  const lifted = (t: number, th: number, h: number) => surf(t, th).addScaledVector(normalAt(t, th), h);
  /** Repère posé sur la surface : y le long de la normale, x le long de la chaussure. */
  const onSurface = (t: number, th: number, h = 0) => {
    const n = normalAt(t, th);
    const along = surf(t + 0.005, th).sub(surf(t - 0.005, th)).normalize();
    const across = along.clone().cross(n).normalize();
    return new Matrix4().makeBasis(n.clone().cross(across), n, across).setPosition(lifted(t, th, h));
  };

  // Passants : une petite boucle de chaque côté de la languette, à chaque cran.
  const loopTh = 0.4;
  for (const t of LOOPS) for (const zs of [1, -1] as const) solid(new BoxGeometry(0.011, 0.0026, 0.0045), REGION.jersey, onSurface(t, sideTh(loopTh, zs), 0.0008));

  // Le câble : de la molette au premier passant.
  const tDial = 0.3;
  const thDial = sideTh(0.95, outer);
  const cable = [0, 0.35, 0.7, 1].map((k) => lifted(tDial + (LOOPS[0]! - tDial) * k, sideTh(0.95 + (loopTh - 0.95) * k, outer), 0.0012));
  solid(new TubeGeometry(new CatmullRomCurve3(cable), 10, 0.0009, 3), REGION.eyewear);

  // La molette, près du col côté extérieur, perpendiculaire à la tige.
  const dial = new Matrix4().compose(surf(tDial, thDial), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), normalAt(tDial, thDial)), new Vector3(1, 1, 1));
  solid(new CylinderGeometry(0.0128, 0.0138, 0.0085, 14).translate(0, 0.0042, 0), REGION.eyewear, dial);
  solid(new CylinderGeometry(0.0055, 0.0055, 0.002, 8).translate(0, 0.0093, 0), REGION.jersey, dial);
  // Sa base, un écusson plat sous la molette.
  solid(new CylinderGeometry(0.017, 0.017, 0.0016, 14).translate(0, 0.0004, 0), REGION.sole, dial);

  // Couture du bout : d'un flanc à l'autre par-dessus, en arc vers l'avant.
  const seam = Array.from({ length: 13 }, (_, i) => {
    const u = (i / 12) * 2 - 1;
    return lifted(0.875 - 0.075 * Math.abs(u) ** 1.6, u * 1.5, 0.0003);
  });
  solid(new TubeGeometry(new CatmullRomCurve3(seam), 18, 0.0008, 3), REGION.sole);

  // Col rembourré, autour de la cheville.
  const collar = [
    ...Array.from({ length: 7 }, (_, i) => lifted(0.05 + 0.27 * (i / 6), sideTh(0.85 - 0.5 * (i / 6), 1), 0)),
    lifted(TONGUE[0] + 0.02, 0, 0.004),
    ...Array.from({ length: 7 }, (_, i) => lifted(0.32 - 0.27 * (i / 6), sideTh(0.35 + 0.5 * (i / 6), -1), 0)),
  ];
  solid(new TubeGeometry(new CatmullRomCurve3(collar, true), 20, 0.0042, 5, true), REGION.shoe);

  // La cale : un triangle arrondi sous l'avant-pied, pointe vers l'avant.
  solid(new CylinderGeometry(0.03, 0.03, CLEAT_DEPTH, 3), REGION.sole, new Matrix4().compose(new Vector3(ROAD_SHOE_BALL_X + 0.006, -CLEAT_DEPTH / 2, 0), new Quaternion(), new Vector3(1.05, 1, 0.85)));
  // Talonnette, à peine en relief sous le talon.
  solid(new CylinderGeometry(0.014, 0.014, 0.003, 8), REGION.eyewear, new Matrix4().makeTranslation(x(0.07), 0.001, 0));
  return out;
}

/** Recopie un maillage lisse dans `b`, placé par `matrix`. */
function place(b: MeshBuilder, smooth: MeshBuilder, matrix: Matrix4, skin: Skin) {
  const nm = new Matrix3().getNormalMatrix(matrix);
  b.addMesh(
    Array.from({ length: smooth.positions.length / 3 }, (_, i) => ({
      p: new Vector3().fromArray(smooth.positions, i * 3).applyMatrix4(matrix),
      n: new Vector3().fromArray(smooth.normals, i * 3).applyMatrix3(nm).normalize(),
      region: smooth.regions[i]!,
      skin,
    })),
    smooth.indices,
  );
}

/**
 * Ajoute une chaussure à `b`, chaque sommet placé par `matrix` (sans miroir : il retournerait les faces) ; `outer` : signe
 * de `z` du côté extérieur du pied, où vont la molette et le câble.
 */
export function addRoadShoe(b: MeshBuilder, matrix: Matrix4, skin: Skin, outer: 1 | -1): void {
  place(b, body(skin), matrix, skin);
  place(b, tongue(skin), matrix, skin);
  const vertices: { p: Vector3; n: Vector3; region: number; skin: Skin }[] = [];
  const indices: number[] = [];
  for (const { p, region } of parts(outer)) {
    const [a, c, d] = p.map((v) => v.clone().applyMatrix4(matrix)) as [Vector3, Vector3, Vector3];
    const fn = c.clone().sub(a).cross(d.clone().sub(a)).normalize();
    for (const v of [a, c, d]) {
      indices.push(vertices.length);
      vertices.push({ p: v, n: fn, region, skin });
    }
  }
  b.addMesh(vertices, indices);
}
