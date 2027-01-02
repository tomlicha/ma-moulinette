/**
 * Les bidons et leurs porte-bidons, d'après de vrais produits (aucune marque) :
 * - `bidon` : le bidon de vélo souple de 600 ml, 74 mm de diamètre : fond arrondi, gorge de préhension où les bras du
 *   porte-bidon viennent se loger, épaule courte, bouchon vissé plus étroit et sa tétine à tirer ;
 * - `sportCage` : le porte-bidon de carbone à deux bras qui enlacent le bidon, patte arrière et crochet sous le fond ;
 * - `wireCage` : le porte-bidon en fil d'acier des vélos d'autrefois ;
 * - `aeroReservoir` : le réservoir aéro des contre-la-montre, couché entre les prolongateurs : un profil d'aile vu de
 *   côté (nez rond devant, queue tronquée), flancs plats, trappe de remplissage et paille à pipette.
 * Un bidon se décrit par le centre de son fond `base` et son axe `axis`, du fond vers la tétine ; `away` pointe à
 * l'opposé de ce qui le porte (le tube, la selle). Les porte-bidons prennent le même repère.
 */
import { Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { BIDON_PROFILE, BIDON_RADIUS } from '../../src/render/core/bidon-profile.ts';
import { curve, MeshBuilder, oval, polyline, roundEnds, type SectionPoint } from './mesh.ts';

const TAU = Math.PI * 2;

/** Profil de révolution : `[distance au fond, rayon]`, en m, du fond à la tétine. */
type Profile = readonly (readonly [number, number])[];

/** Rayon du profil à la distance `s`, en lignes droites entre ses points : des paliers nets, sans les marches de `keys`. */
function radiusOf(profile: Profile, s: number): number {
  for (let i = 1; i < profile.length; i++) {
    const [s1, r1] = profile[i]!;
    if (s > s1) continue;
    const [s0, r0] = profile[i - 1]!;
    return r0 + ((r1 - r0) * (s - s0)) / (s1 - s0 || 1);
  }
  return profile[profile.length - 1]![1];
}

/** Bidon blanc d'autrefois : épaule ronde, col étroit, bouchon noir à petit bec. */
const VINTAGE: Profile = [
  [0, 0.029], [0.005, 0.0338], [0.012, 0.035], [0.132, 0.035], [0.146, 0.034], [0.158, 0.03], [0.167, 0.0235],
  [0.172, 0.019], [0.176, 0.019], [0.1765, 0.0222], [0.196, 0.0222], [0.199, 0.018], [0.2, 0.01], [0.214, 0.0075], [0.216, 0.0045],
];
export const VINTAGE_RADIUS = 0.035;
export const VINTAGE_LENGTH = 0.216;

/** Repère d'un bidon : `point(s, r, φ)` à `s` du fond, à `r` de l'axe, `φ` nul du côté libre, π contre le support. */
export function bottleFrame(base: Vector3, axis: Vector3, away: Vector3) {
  const u = axis.clone().normalize();
  const f = away.clone().addScaledVector(u, -away.dot(u)).normalize();
  const w = new Vector3().crossVectors(u, f);
  const dir = (phi: number) => f.clone().multiplyScalar(Math.cos(phi)).addScaledVector(w, Math.sin(phi));
  const point = (s: number, r: number, phi: number) => base.clone().addScaledVector(u, s).addScaledVector(dir(phi), r);
  /** Direction radiale d'un point quelconque : une bande qui reste couchée sur le bidon. */
  const radial = (p: Vector3) => {
    const d = p.clone().sub(base);
    return d.addScaledVector(u, -d.dot(u)).normalize();
  };
  return { u, f, w, dir, point, radial };
}

function turned(b: MeshBuilder, base: Vector3, axis: Vector3, away: Vector3, profile: Profile, region: (s: number) => number, cuts: number[], radial = 8) {
  const { u, f } = bottleFrame(base, axis, away);
  const length = profile[profile.length - 1]![0];
  b.sweep({
    path: polyline([base, base.clone().addScaledVector(u, length)]),
    ds: 0.12,
    radial,
    front: f,
    sCuts: [...profile.map(([s]) => s), ...cuts],
    section: (s, th) => {
      const r = radiusOf(profile, s);
      return oval(th, r, r, r, r);
    },
    region: (s) => region(s),
    capStart: 'flat',
    capEnd: 'flat',
  });
}

/** Un bidon de route : corps clair, large bande au ton du cadre et son filet, bouchon noir, tétine au ton du cadre. */
export function bidon(b: MeshBuilder, base: Vector3, axis: Vector3, away: Vector3) {
  turned(b, base, axis, away, BIDON_PROFILE, (s) => {
    if (s > 0.2165) return REGION.frame;
    if (s > 0.184) return REGION.carbon;
    if (s > 0.045 && s < 0.094) return REGION.frame;
    if (s > 0.1 && s < 0.106) return REGION.frameAlt;
    return REGION.decal;
  }, [0.045, 0.094, 0.1, 0.106], 14);
}

export function vintageBidon(b: MeshBuilder, base: Vector3, axis: Vector3, away: Vector3) {
  turned(b, base, axis, away, VINTAGE, (s) => {
    if (s > 0.2) return REGION.decal;
    if (s > 0.176) return REGION.carbon;
    return s > 0.052 && s < 0.1 ? REGION.frame : REGION.decal;
  }, [0.052, 0.1], 14);
}

/** Une bande plate le long d'un chemin, couchée sur le bidon : `thick` en épaisseur, `wide` de large. */
function ribbon(b: MeshBuilder, points: Vector3[], radial: (p: Vector3) => Vector3, thick: number, wide: number, region: number) {
  const path = curve(smoothThrough(points), 48);
  b.sweep({
    path,
    ds: 0.018,
    radial: 6,
    front: radial(points[0]!),
    frontAt: (_s, p) => radial(p),
    section: (s, th) => {
      const k = roundEnds(s, 0, path.length, 0.004, 0.004);
      return oval(th, thick * k, thick * k, wide * k, wide * k, 3);
    },
    region,
    capStart: 'pole',
    capEnd: 'pole',
  });
}

/** Courbe de Catmull-Rom par des points : les pattes et les fils d'un porte-bidon n'ont pas d'angle vif. */
function smoothThrough(points: Vector3[]) {
  return (t: number) => {
    const n = points.length - 1;
    const i = Math.min(n - 1, Math.floor(t * n));
    const k = t * n - i;
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)]!, points[i]!, points[i + 1]!, points[Math.min(n, i + 2)]!];
    const at = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k);
    return new Vector3(at(p0.x, p1.x, p2.x, p3.x), at(p0.y, p1.y, p2.y, p3.y), at(p0.z, p1.z, p2.z, p3.z));
  };
}

/** Écart entre le bidon et les bras de son porte-bidon, à leur milieu. */
const HOLD = 0.0016;

/**
 * Porte-bidon de carbone : la patte contre le support, le crochet sous le fond, et de chaque côté un bras qui part du bas
 * de la patte, monte en enlaçant le bidon et finit logé dans sa gorge, en laissant la face libre ouverte.
 */
export function sportCage(b: MeshBuilder, base: Vector3, axis: Vector3, away: Vector3) {
  const { point, radial } = bottleFrame(base, axis, away);
  const R = BIDON_RADIUS + HOLD;
  const back = Math.PI;
  ribbon(b, [point(0.02, R + 0.0012, back), point(0.07, R + 0.0012, back), point(0.118, R + 0.0012, back)], radial, 0.002, 0.012, REGION.carbon);
  // Le crochet : il descend de la patte et passe sous le fond.
  ribbon(b, [point(0.034, R + 0.001, back), point(0.006, R + 0.001, back), point(-0.0045, 0.03, back), point(-0.0045, 0.012, back)], radial, 0.002, 0.011, REGION.carbon);
  for (const side of [1, -1]) {
    const at = (s: number, r: number, turn: number) => point(s, r, back - side * turn);
    ribbon(b, [at(0.028, R, 0.16), at(0.032, R, 0.8), at(0.05, R, 1.55), at(0.084, R, 2.05), at(0.112, R, 2.28), at(0.132, 0.0352, 2.3)], radial, 0.0021, 0.0052, REGION.carbon);
    // La jambe de force qui remonte de la patte vers le haut du bras.
    ribbon(b, [at(0.11, R + 0.0008, 0.2), at(0.103, R + 0.0004, 1.0), at(0.084, R, 2.05)], radial, 0.0018, 0.0036, REGION.carbon);
  }
}

/** Porte-bidon en fil d'acier : deux montants, la semelle en boucle sous le fond, le cerceau et le crochet sur l'épaule. */
export function wireCage(b: MeshBuilder, base: Vector3, axis: Vector3, away: Vector3) {
  const { point, radial } = bottleFrame(base, axis, away);
  const WIRE = 0.0023;
  const R = VINTAGE_RADIUS + WIRE;
  const back = Math.PI;
  const wire = (points: Vector3[]) => ribbon(b, points, radial, WIRE, WIRE, REGION.chrome);
  for (const side of [1, -1]) {
    const at = (s: number, r: number, turn: number) => point(s, r, back - side * turn);
    wire([at(-0.0035, 0.026, 0.4), at(0.006, R, 0.34), at(0.06, R, 0.3), at(0.14, R, 0.26), at(0.156, 0.0345, 0.1)]);
    // Le cerceau : des montants vers la face libre, en montant un peu.
    wire([at(0.062, R, 0.3), at(0.072, R, 1.3), at(0.086, R, 2.25), at(0.09, R, 3.06)]);
    // La semelle, sous le fond.
    wire([at(-0.0035, 0.026, 0.4), at(-0.0042, 0.027, 1.3), at(-0.0042, 0.024, 2.4), at(-0.0042, 0.022, 3.1)]);
  }
  // Le crochet qui retient l'épaule.
  wire([point(0.154, 0.0345, back - 0.11), point(0.162, 0.0295, back), point(0.154, 0.0345, back + 0.11)]);
}

/** Demi-épaisseur d'un profil d'aile symétrique (NACA à quatre chiffres), de 1 à son maître-couple, à 30 % du nez. */
export function airfoilThickness(u: number): number {
  return 10 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u ** 2 + 0.2843 * u ** 3 - 0.1015 * u ** 4);
}

/** La queue est coupée là : plus fine, elle ne contiendrait plus rien. */
const AERO_CUT = 0.93;
export const AERO = { half: 0.043, up: 0.037, down: 0.064 };
/** Hauteur, en cosinus de l'angle de section, du filet clair entre la coque au ton du cadre et le ventre noir. */
const BELLY = 0.22;
const STRIPE = 0.02;

/**
 * Le réservoir aéro, du nez `nose` à la queue `tail` (de son axe). Le dessus au ton du cadre, un filet clair, le ventre
 * en carbone ; sur le dessus, la trappe de remplissage à clapet.
 */
export function aeroReservoir(b: MeshBuilder, nose: Vector3, tail: Vector3) {
  const end = nose.clone().lerp(tail, AERO_CUT);
  const path = polyline([nose, end]);
  const chord = nose.distanceTo(tail);
  const cuts = [Math.acos(BELLY), Math.acos(STRIPE)].flatMap((a) => [a, TAU - a]);
  const u = tail.clone().sub(nose).normalize();
  const up = new Vector3(0, 1, 0).addScaledVector(u, -u.y).normalize();
  b.sweep({
    path,
    ds: 0.022,
    radial: 18,
    front: up,
    sCuts: [0.0008, 0.0036, 0.009],
    thetaCuts: cuts,
    section: (s, th) => {
      const k = airfoilThickness(s / chord);
      return oval(th, AERO.up * k, AERO.down * k, AERO.half * k, AERO.half * k, 2.4) as SectionPoint;
    },
    region: (_s, th) => {
      const c = Math.cos(th);
      if (c > BELLY) return REGION.frame;
      return c > STRIPE ? REGION.decal : REGION.carbon;
    },
    capStart: 'pole',
    capEnd: 'flat',
  });
  // La trappe de remplissage : un col ovale et son clapet de silicone.
  const at = 0.44;
  const top = nose.clone().lerp(tail, at).addScaledVector(up, AERO.up * airfoilThickness(at));
  const lid = (length: number, wide: number, rise: number, thick: number, shift: number, region: number) => {
    const c = top.clone().addScaledVector(up, rise).addScaledVector(u, shift);
    const from = c.clone().addScaledVector(u, -length / 2);
    const run = polyline([from, from.clone().addScaledVector(u, length)]);
    b.sweep({
      path: run,
      ds: 0.012,
      radial: 8,
      front: up,
      section: (s, th) => {
        const k = roundEnds(s, 0, run.length, length * 0.4);
        return oval(th, thick * k, thick * k, wide * k, wide * k, 3) as SectionPoint;
      },
      region,
      capStart: 'pole',
      capEnd: 'pole',
    });
  };
  lid(0.05, 0.017, 0, 0.005, 0, REGION.carbon);
  lid(0.036, 0.0115, 0.0045, 0.0035, 0.002, REGION.rubber);
}

/** La paille : un passe-paroi, un tube clair le long de `points` et une pipette noire à bout au ton du cadre. */
export function straw(b: MeshBuilder, points: Vector3[]) {
  const path = curve(smoothThrough(points), 48);
  const front = new Vector3(1, 0, 0);
  b.sweep({ path, ds: 0.018, radial: 6, front, section: (_s, th) => oval(th, 0.0037, 0.0037, 0.0037, 0.0037), region: REGION.decal, capStart: 'open', capEnd: 'open' });
  const root = points[0]!;
  turned(b, root.clone().add(new Vector3(0, -0.004, 0)), points[1]!.clone().sub(root), front, [[0, 0.0085], [0.012, 0.0075], [0.016, 0.005]], () => REGION.carbon, []);
  const tip = points[points.length - 1]!;
  const dir = tip.clone().sub(points[points.length - 2]!).normalize();
  turned(b, tip.clone().addScaledVector(dir, -0.006), dir, front, [[0, 0.005], [0.01, 0.0064], [0.02, 0.006], [0.0205, 0.0042], [0.027, 0.003]], (s) => (s > 0.0202 ? REGION.frame : REGION.carbon), [0.0202]);
}
