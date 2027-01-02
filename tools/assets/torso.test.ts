import { readFile } from 'node:fs/promises';
import { Matrix4, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { BIND_CRANK, DEFAULT_BODY, SKELETON, solvePose, solveTorsoAngle } from '../../src/render/riders/rider-pose.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { armTube, bodyImplicit, cageTorso, collarHeight, torsoTube } from './avatar.ts';
import { BIKE_FIT } from './bike.ts';
import { FIGURE } from './figure.ts';
import { createIO } from './gltf.ts';
import { headFrame, HEAD_SCALE } from './head.ts';
import { Tube, type Shape } from './sdf.ts';

const seated = solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT));
const standing = solveBindPose();

/** Volume intérieur d'une forme, compté sur une grille de 1 cm. */
function volume(shape: Shape, tube: Tube): number {
  const lo = new Vector3(Infinity, Infinity, Infinity);
  const hi = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const p of tube.spec.points) { lo.min(p); hi.max(p); }
  lo.subScalar(0.2);
  hi.addScalar(0.2);
  let n = 0;
  for (let x = lo.x; x < hi.x; x += 0.01) for (let y = lo.y; y < hi.y; y += 0.01) for (let z = lo.z; z < hi.z; z += 0.01) if (shape.sdf(x, y, z) < 0) n++;
  return n * 1e-6;
}

// Demi-largeur attendue du buste à l'acromion : un peu en dedans de l'épaule du squelette, le bras et le deltoïde
// couvrant le reste ; la femme a les épaules plus étroites sur le même squelette (`ArmShape.inset`).
// La pente se mesure depuis l'extérieur du col montant : celui de la femme (cou à 0,82 de celui de l'homme) est 1,5 cm
// plus près de l'axe.
describe.each([
  ['l’homme', FIGURE.m.torso, DEFAULT_BODY.shoulderHalfWidth - 0.018, 0.085],
  ['la femme', FIGURE.f.torso, DEFAULT_BODY.shoulderHalfWidth - 0.025, 0.07],
] as const)('buste de %s en cage', (_, M, shoulder, neckEdge) => {
  let trunkSeated: Shape, trunkStanding: Shape, tubeSeated: Tube, tubeStanding: Tube;
  let body: ReturnType<typeof bodyImplicit>;
  beforeAll(() => {
    tubeSeated = new Tube(torsoTube(seated, M));
    tubeStanding = new Tube(torsoTube(standing, M));
    trunkSeated = cageTorso(tubeSeated, M.cage!);
    body = bodyImplicit(standing, false, { glove: false, grip: 'relaxed' }, M);
    // Le buste debout est la première forme du corps : déjà calculé.
    trunkStanding = body.implicit.shapes[0]!;
  }, 600_000);

  it('garde son volume assis comme debout', () => {
    const a = volume(trunkSeated, tubeSeated);
    const b = volume(trunkStanding, tubeStanding);
    expect(Math.abs(a - b) / b).toBeLessThan(0.05);
  }, 120_000);

  // Vu de profil au garage : une poitrine bien plus profonde que le ventre paraissait gonflée. La carrure peut
  // s'épaissir, pourvu que la taille suive.
  it.runIf(M === FIGURE.m.torso)('de profil, n’a pas la poitrine bombée', () => {
    const nb = standing.joints.neckBase;
    /** Devant et dos de la silhouette (m, depuis la base du cou), `d` m sous elle. */
    const profile = (d: number) => {
      let front = -Infinity;
      let back = Infinity;
      for (const x of [0, 0.03, 0.06, 0.09]) {
        for (let z = 0.2; z > front; z -= 0.001) if (trunkStanding.sdf(nb.x + x, nb.y - d, nb.z + z) < 0) front = z;
        for (let z = -0.2; z < back; z += 0.001) if (trunkStanding.sdf(nb.x + x, nb.y - d, nb.z + z) < 0) back = z;
      }
      return { front, back };
    };
    const chest = [0.14, 0.18, 0.22].map(profile);
    const waist = profile(0.38);
    for (const c of chest) expect((c.front - c.back) / (waist.front - waist.back)).toBeLessThan(1.2);
    expect(Math.max(...chest.map((c) => c.front)) - waist.front).toBeLessThan(0.025);
  }, 120_000);

  it('a les épaules à la largeur du squelette', () => {
    const nb = standing.joints.neckBase;
    const sh = standing.joints.shoulder_l;
    const dir = Math.sign(sh.x - nb.x);
    let half = 0;
    for (let y = sh.y - 0.01; y <= sh.y + 0.03; y += 0.002)
      for (let z = nb.z - 0.14; z < nb.z + 0.14; z += 0.002)
        for (let x = 0.3; x > half; x -= 0.0005) if (trunkStanding.sdf(nb.x + dir * x, y, z) < 0) { half = x; break; }
    expect(Math.abs(half - shoulder)).toBeLessThan(0.008);
  }, 120_000);

  it('descend en pente du cou à l’épaule, sans plateau', () => {
    const nb = standing.joints.neckBase;
    const dir = Math.sign(standing.joints.shoulder_l.x - nb.x);
    // Haut de la silhouette de face, à `dx` de l'axe du cou.
    const top = (dx: number) => {
      for (let y = nb.y + 0.06; y > nb.y - 0.15; y -= 0.0005)
        for (let z = nb.z - 0.14; z < nb.z + 0.14; z += 0.004) if (body.implicit.sdf(nb.x + dir * dx, y, z) < 0) return y;
      return NaN;
    };
    const t = [0, 0.03, 0.06, 0.09, 0.12].map((d) => top(neckEdge + d));
    const slope = (Math.atan2(t[0]! - t[3]!, 0.09) * 180) / Math.PI;
    expect(slope).toBeGreaterThan(20);
    expect(slope).toBeLessThan(30);
    // Chaque tronçon de 3 cm descend : pas de palier horizontal qui ferait l'épaule carrée.
    for (let i = 1; i < t.length; i++) expect(t[i - 1]! - t[i]!).toBeGreaterThan(0.003);
  }, 120_000);

  it('n’a pas un cou de girafe : les trapèzes montent vers le cou, l’oreille reste près des épaules', () => {
    const nb = standing.joints.neckBase;
    const dir = Math.sign(standing.joints.shoulder_l.x - nb.x);
    const edge = neckEdge - 0.01; // contre le cou
    let top = -Infinity;
    for (let z = nb.z - 0.14; z < nb.z + 0.14; z += 0.004)
      for (let y = nb.y + 0.08; y > Math.max(top, nb.y - 0.15); y -= 0.0005)
        if (body.implicit.sdf(nb.x + dir * edge, y, z) < 0) { top = y; break; }
    // Au bord du cou, le maillot reste à hauteur de la base du cou : des trapèzes de coureur, secs (Tom : « trop
    // importants par rapport aux vrais cyclistes »), sans retomber sous elle.
    expect(top - nb.y).toBeGreaterThan(-0.005);
    // Du lobe de l'oreille au maillot, sur le côté : la peau du cou visible (13 cm avant, l'effet girafe).
    const lobe = headFrame(standing).origin.y - 0.036 * HEAD_SCALE;
    expect(lobe - top).toBeLessThan(0.115);
  }, 120_000);

  it('se raccorde sans pli au bassin, aux bras et au cou', () => {
    const J = standing.joints;
    const lines: [Vector3, Vector3][] = [
      [new Vector3(J.hip_l.x + 0.08, J.hip_l.y + 0.1, J.hip_l.z), new Vector3(J.hip_l.x + 0.08, J.hip_l.y + 0.25, J.hip_l.z)], // flanc, du bassin à la taille
      [new Vector3(J.shoulder_l.x - 0.06, J.shoulder_l.y + 0.06, J.shoulder_l.z), new Vector3(J.shoulder_l.x + 0.06, J.shoulder_l.y + 0.06, J.shoulder_l.z)], // dessus de l'épaule
      [new Vector3(J.neckBase.x + 0.1, J.neckBase.y - 0.03, J.neckBase.z), new Vector3(J.neckBase.x - 0.1, J.neckBase.y - 0.03, J.neckBase.z)], // devant le cou
    ];
    for (const [a, b] of lines) {
      const n = Math.round(a.distanceTo(b) / 0.0005);
      const d: number[] = [];
      for (let i = 0; i <= n; i++) {
        const p = a.clone().lerp(b, i / n);
        d.push(body.implicit.sdf(p.x, p.y, p.z));
      }
      // Pas de cassure : la variation d'une lecture à la suivante ne saute pas de plus de 0,3 mm. Seulement près de la
      // peau : au cœur du volume, la distance bascule d'une face à l'autre sans rien dessiner.
      for (let i = 1; i < n; i++) if (Math.abs(d[i]!) < 0.02) expect(Math.abs(d[i + 1]! - 2 * d[i]! + d[i - 1]!)).toBeLessThan(0.0003);
    }
  }, 120_000);

  it('garde les zones du maillot aux mêmes hauteurs que le buste en tube', () => {
    // Même rayon partant de l'axe : la surface de la cage et celle du tube portent la même zone.
    const surface = (shape: Shape, tube: Tube, s: number, th: number) => {
      const out = new Vector3();
      for (let r = 0.01; r < 0.3; r += 0.0005) {
        tube.at(s, Math.sin(th) * r, Math.cos(th) * r, out);
        if (shape.sdf(out.x, out.y, out.z) > 0) return out;
      }
      return out;
    };
    let same = 0;
    const N = 500;
    for (let i = 0; i < N; i++) {
      const s = 0.18 + (0.45 * (i + 0.5)) / N;
      const th = ((i * 2.399963) % (2 * Math.PI)) - Math.PI;
      const a = surface(trunkStanding, tubeStanding, s, th);
      const b = surface(tubeStanding, tubeStanding, s, th);
      if (trunkStanding.regionAt(a) === tubeStanding.regionAt(b)) same++;
    }
    expect(same / N).toBeGreaterThanOrEqual(0.98);
  }, 120_000);
});

describe('col du maillot', () => {
  it('monte de la gorge à la nuque, sans descendre en route', () => {
    const h = Array.from({ length: 19 }, (_, i) => collarHeight((i * Math.PI) / 18));
    for (let i = 1; i < h.length; i++) expect(h[i]!).toBeGreaterThanOrEqual(h[i - 1]!);
    expect(h.at(-1)! - h[0]!).toBeGreaterThan(0.03);
    expect(collarHeight(-1)).toBeCloseTo(collarHeight(1), 6);
  });
});

// Mensurations d'un cycliste d'1,75 m : au-delà, les épaules paraissent massives de face.
describe('proportions du haut du corps', () => {
  /** Tour du bras à mi-biceps (m), lu sur le profil du tube. */
  const biceps = (shape: typeof FIGURE.m.torso) => {
    const tube = armTube(standing, 'l', 1, false, shape.arm);
    const s = tube.points[0]!.distanceTo(tube.points[1]!) + 0.12;
    let sum = 0;
    for (let i = 0; i < 90; i++) sum += tube.radius(s, (2 * Math.PI * i) / 90);
    return (sum * 2 * Math.PI) / 90;
  };

  // L'homme bien bâti (Tom : « encore plus épais »), sans aller jusqu'à l'haltérophile.
  it('des bras pleins chez l’homme, plus fins chez la femme', () => {
    expect(biceps(FIGURE.m.torso)).toBeGreaterThan(0.32);
    expect(biceps(FIGURE.m.torso)).toBeLessThan(0.36);
    expect(biceps(FIGURE.f.torso)).toBeGreaterThan(0.24);
    expect(biceps(FIGURE.f.torso)).toBeLessThan(0.29);
  });

  it('la femme a l’épaule rentrée plus que l’homme, de chaque côté', () => {
    expect(FIGURE.f.torso.arm.inset - FIGURE.m.torso.arm.inset).toBeGreaterThanOrEqual(0.008);
  });
});

// Vu de dos, sur le vélo : la peau va du dos au bras sans sillon (`TorsoShape.rearShoulder`).
describe.each([
  ['l’homme', FIGURE.m.torso, 0.16],
  ['la femme', FIGURE.f.torso, 0.15],
] as const)('arrière de l’épaule de %s', (_, shape, arm) => {
  it('le dos reste bombé jusqu’au bras, sans creux', () => {
    const { implicit } = bodyImplicit(seated, true, { glove: true, grip: 'hood' }, shape);
    const v = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
    const { x, y, z } = seated.bases.chest;
    const [side, up, front] = [v(x), v(y), v(z)];
    const neck = v(seated.joints.neckBase);
    const fromNeck = v(seated.joints.shoulder_l).sub(neck);
    const [sign, height] = [Math.sign(fromNeck.dot(side)), fromNeck.dot(up) - 0.04];
    /** Profondeur de la peau du dos (m), à `out` m de la colonne, 4 cm sous l'épaule. */
    const depth = (out: number) => {
      const p = new Vector3();
      for (let back = 0.2; back > -0.05; back -= 0.0005) {
        p.copy(neck).addScaledVector(up, height).addScaledVector(side, sign * out).addScaledVector(front, -back);
        if (implicit.sdf(p.x, p.y, p.z) < 0) return back;
      }
      return NaN;
    };
    // Jusqu'au bras (`arm`, m de la colonne), tous les centimètres.
    const profile = Array.from({ length: Math.round((arm - 0.1) / 0.01) + 1 }, (_, i) => depth(0.1 + i * 0.01));
    // Un creux, c'est une pente qui s'adoucit après avoir plongé : différence seconde positive.
    for (let i = 1; i < profile.length - 1; i++) expect(profile[i + 1]! - 2 * profile[i]! + profile[i - 1]!).toBeLessThan(0.0022);
  }, 600_000);
});

describe('poitrine de la femme', () => {
  const F = FIGURE.f.torso;
  const tube = new Tube(torsoTube(standing, F));
  let trunk: Shape;
  beforeAll(() => {
    trunk = cageTorso(tube, F.cage!);
  }, 600_000);

  it('rejoint la cage thoracique sans arête (profil au milieu, courbure ≤ 1/8 mm⁻¹)', () => {
    // Rayon de la surface droit devant, le long du buste, de sous la poitrine à son sommet, au pas de 1 mm.
    const out = new Vector3();
    const r: number[] = [];
    for (let s = 0.33; s <= 0.49; s += 0.001) {
      let k = 0.01;
      while (k < 0.3) {
        tube.at(s, 0, k, out);
        if (trunk.sdf(out.x, out.y, out.z) > 0) break;
        k += 0.0002;
      }
      r.push(k);
    }
    for (let i = 2; i < r.length - 2; i++) {
      const d1 = (r[i + 2]! - r[i - 2]!) / 0.004;
      const d2 = (r[i + 2]! - 2 * r[i]! + r[i - 2]!) / 0.002 ** 2 / 4;
      expect(Math.abs(d2) / (1 + d1 * d1) ** 1.5).toBeLessThan(125);
    }
  }, 120_000);

  it('sans pli sous la poitrine dans le modèle exporté (normales voisines à moins de 25°)', async () => {
    const io = await createIO();
    const doc = await io.readBinary(new Uint8Array(await readFile(new URL('../../src/assets/runner-f.glb', import.meta.url))));
    const prim = doc.getRoot().listMeshes().find((m) => m.getName() === 'body')!.listPrimitives()[0]!;
    const [P, N, I] = [prim.getAttribute('POSITION')!, prim.getAttribute('NORMAL')!, prim.getIndices()!];
    // Positions quantifiées : l'os du buste, posé, fois sa matrice inverse de liaison, les remet dans la pose debout.
    const skin = doc.getRoot().listSkins()[0]!;
    const ci = skin.listJoints().findIndex((j) => j.getName() === 'chest');
    const def = SKELETON.find((d) => d.bone === 'chest')!;
    const B = standing.bases[def.bone];
    const J = standing.joints[def.from];
    const bone = new Matrix4().makeBasis(new Vector3(B.x.x, B.x.y, B.x.z), new Vector3(B.y.x, B.y.y, B.y.z), new Vector3(B.z.x, B.z.y, B.z.z)).setPosition(J.x, J.y, J.z);
    const toPose = bone.multiply(new Matrix4().fromArray(skin.getInverseBindMatrices()!.getElement(ci, []) as number[]));
    const v = (i: number) => new Vector3().fromArray(P.getElement(i, []) as number[]).applyMatrix4(toPose);
    // Normales des sommets (celles de l'éclairage) le long de chaque arête des triangles sous la poitrine, devant.
    // Les normales des faces ne disent rien ici : la découpe des couleurs du maillot laisse des triangles fins.
    const nrm = (i: number) => new Vector3().fromArray(N.getElement(i, []) as number[]).transformDirection(toPose);
    let count = 0;
    let worst = 0;
    for (let t = 0; t < I.getCount(); t += 3) {
      const [a, b, c] = [I.getScalar(t), I.getScalar(t + 1), I.getScalar(t + 2)];
      const m = v(a).add(v(b)).add(v(c)).divideScalar(3);
      const loc = tube.locate(m.x, m.y, m.z);
      if (loc.s < 0.36 || loc.s > 0.45 || Math.abs(loc.theta) > 0.9) continue;
      // La fermeture éclair posée sur le maillot est une pièce à part, fine : ses arêtes ne sont pas un pli du buste.
      if ([REGION.rubber, REGION.steel].includes(prim.getAttribute('_REGION')!.getScalar(a) as never)) continue;
      count++;
      for (const [x, y] of [[a, b], [b, c], [c, a]] as const) worst = Math.max(worst, (nrm(x).angleTo(nrm(y)) * 180) / Math.PI);
    }
    expect(count).toBeGreaterThan(100);
    expect(worst).toBeLessThan(25);
  }, 120_000);
});
