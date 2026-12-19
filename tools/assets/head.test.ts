import { readFile } from 'node:fs/promises';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { BIND_CRANK, SKELETON, solvePose, solveTorsoAngle } from '../../src/render/riders/rider-pose.ts';
import { BIKE_FIT } from './bike.ts';
import { FIGURE } from './figure.ts';
import { createIO } from './gltf.ts';
import { browRelief, buildEyes, buildLashes, ear, EAR_C, EYE_C, gazeFor, upperLid, headFrame, headRegion, headSdf, HEAD_SCALE, skinSdf, skinTint, toLocal } from './head.ts';
import { MeshBuilder } from './mesh.ts';

/** Surface de la tête vue de face : profondeur z du premier point de peau sur la droite (x, y). */
function surfaceZ(x: number, y: number) {
  let lo = 0;
  let hi = 0.16;
  for (let z = hi; z > 0; z -= 0.0005)
    if (headSdf(x, y, z) < 0) {
      lo = z;
      hi = z + 0.0005;
      break;
    }
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (headSdf(x, y, m) < 0) lo = m;
    else hi = m;
  }
  return lo;
}

const mm = (v: number) => v * 1000;

/** Le visage d'homme d'origine, sans sa cage : le modelé d'avant, par le même code. */
const ORIGINAL = { ...FIGURE.m.face, cage: undefined, noseCage: undefined, lipsCage: undefined };

describe('oreille', () => {
  // Relevé sur main avant toute modification du visage : Tom trouve l'oreille bien, elle ne doit pas bouger.
  const EAR = [0.0146428345,0.00964554961,0.0076245884,0.00544611655,0.00393317864,0.00431053514,0.00890412466,0.0149111396,0.0112755668,0.0093892112,0.00571524761,0.00122378772,-0.00187405315,-0.000824498996,0.00452325968,0.0104628954,0.0112631052,0.00820162025,0.00374195931,-0.000571590155,-0.0025176086,0.000130190641,0.00623140184,0.0126447302,0.011195672,0.0092208722,0.0075765394,0.00584077129,0.00448591097,0.00624418881,0.0125538585,0.0188211899,0.0112755668,0.00949035266,0.00778352217,0.00628381168,0.006824256,0.0121265781,0.0178394464,0.023896571,0.0152285774,0.00961807654,0.00430483162,-0.0000631400651,-0.00115769737,0.0024271575,0.00739948647,0.0127007876,0.0108907507,0.00443945865,-0.0000588118947,-0.00155550837,-0.00097920634,0.000670614057,0.00431138015,0.00992427082,0.00499530547,0.00153518377,-0.000217896963,-0.00175313914,-0.000524670153,0.000335878021,0.00570815336,0.0118607957,0.00384735909,0.00149066411,0.0000820396465,-0.00148689212,-0.0016928964,0.0042047673,0.0106901637,0.0172150422,0.00564911804,0.00212172607,0.000485753256,0.00144124822,0.00512116029,0.0102714329,0.0161106811,0.0222981782,0.0177535689,0.0112527549,0.0059314345,0.00410100769,0.00518764401,0.00738946694,0.00964526985,0.0127123403,0.0123787583,0.00603669519,0.00239468763,0.00315338573,0.00504663983,0.00729236335,0.00897465252,0.0121916363,0.00656115494,0.00100987871,0.00247342213,0.00446886292,0.00565450613,0.00713444038,0.00940203652,0.0121525691,0.00500951284,0.000626056367,0.00223086167,0.00418606719,0.00492155805,0.00780481456,0.00988592146,0.0156010024,0.0066523343,0.00259073482,0.00254138743,0.00424302866,0.00650912997,0.00909734153,0.0146911181,0.0207250238,0.0182412262,0.0134124358,0.0108681404,0.0115398638,0.0126213883,0.0147898159,0.0169302552,0.0190922505,0.014554905,0.00930046295,0.0101046818,0.01068847,0.0122620742,0.0145133962,0.0162189016,0.0186838043,0.00879884828,0.00864057797,0.00948942628,0.0119148096,0.0133827925,0.0146453842,0.0164294317,0.0191076621,0.00773241853,0.00833140899,0.00945633939,0.0115746691,0.0127552311,0.0147992186,0.0175776898,0.0192839733,0.00844583206,0.00907898672,0.00989185717,0.0114493522,0.0136675517,0.0159542988,0.0176200549,0.0194618407,0.0213984264,0.0170711667,0.0185005755,0.0192397759,0.0202161789,0.0223530486,0.0243733861,0.0265139321,0.0164357204,0.0170711667,0.0178735938,0.01844207,0.0198295951,0.0218565406,0.0236979741,0.0258572489,0.0154072484,0.0164988826,0.0171353406,0.0192431987,0.0211481446,0.0223600153,0.023843147,0.0262735982,0.0154072484,0.0162111386,0.0171356628,0.0190953574,0.0206056954,0.0222413215,0.0248589223,0.0270546771,0.0154072484,0.0167093912,0.0175809493,0.0190431616,0.0209934071,0.0233756119,0.0253907587,0.0270546771];
  const AROUND = [0.0155385262,0.0103144349,0.00320435674,-0.0000588290262,0.00263561805,0.0120127431,0.00627478135,-0.0017083957,0.000879745874,0.00238922927,0.00826518456,0.00165872211,-0.00106843529,0.000987196077,0.00174784419,0.00581389872,0.000241940784,-0.00121675219,-0.0000810784766,0.00106511979,0.00439137682,0.000866938782,-0.00215335521,-0.000651908991,0.000740773746,0.0192738622,0.0123613039,0.00533661982,0.00560095415,0.00789903418,0.0158464486,0.00838007274,0.00393981157,0.00589163197,0.00778305372,0.011816012,0.00351557887,0.00412096559,0.00624451905,0.00720704157,0.00977259913,0.00274847599,0.00386654389,0.0055281054,0.00647118184,0.00902527946,0.00347134126,0.00331101441,0.00482625873,0.00615087698];

  it('intacte : la même forme sur une grille de 200 points autour de son centre', () => {
    const got: number[] = [];
    for (const dx of [-0.008, 0, 0.008, 0.016, 0.024]) for (const dy of [-0.028, -0.014, 0, 0.014, 0.028]) for (const dz of [-0.024, -0.017, -0.01, -0.003, 0.004, 0.011, 0.018, 0.025])
      got.push(ear(EAR_C[0] + dx, EAR_C[1] + dy, EAR_C[2] + dz));
    expect(got).toHaveLength(200);
    got.forEach((v, i) => expect(v).toBeCloseTo(EAR[i]!, 8));
  });

  it('intacte dans la tête : le visage retouché ne déborde pas sur elle', () => {
    // Relevé à 4 et 10 mm hors du centre de l'oreille sur le visage d'origine (sans cage) : il ne bouge pas.
    const got: number[] = [];
    for (const dx of [0.004, 0.01]) for (const dy of [-0.024, -0.012, 0, 0.012, 0.024]) for (const dz of [-0.03, -0.02, -0.01, 0, 0.01])
      got.push(headSdf(EAR_C[0] + dx, EAR_C[1] + dy, EAR_C[2] + dz, ORIGINAL));
    got.forEach((v, i) => expect(v).toBeCloseTo(AROUND[i]!, 8));
  });

  it('intacte sur la tête modelée en cage : le visage ne recouvre pas plus d’oreille qu’avant', () => {
    // Sur la surface même de l'oreille : la tête en cage ne vient jamais plus près que celle d'origine (elle ne
    // déborde pas sur l'oreille), et le pavillon (à partir de 3 mm hors du centre) ne bouge pas d'un quart de
    // millimètre : à sa racine, la tête plus étroite s'y fond à peine moins (0,2 mm au plus).
    let spill = 0;
    let moved = 0;
    for (let dx = -0.006; dx <= 0.024; dx += 0.0015)
      for (let dy = -0.032; dy <= 0.032; dy += 0.0015)
        for (let dz = -0.026; dz <= 0.026; dz += 0.0015) {
          const p = [EAR_C[0] + dx, EAR_C[1] + dy, EAR_C[2] + dz] as const;
          if (Math.abs(ear(...p)) > 0.0003) continue;
          const d = headSdf(...p, FIGURE.m.face) - headSdf(...p, ORIGINAL);
          if (d < -0.0001) spill++;
          if (dx >= 0.003 && Math.abs(d) > 0.00025) moved++;
        }
    expect(spill).toBe(0);
    expect(moved).toBe(0);
  });
});

describe('lèvres', () => {
  /** Profil au milieu du visage, de 50 à 95 mm sous l'origine (jusqu'au menton), par pas de 0,25 mm. */
  const profile = Array.from({ length: 181 }, (_, i) => {
    const y = -0.05 - i * 0.00025;
    return { y, z: surfaceZ(0, y) };
  });
  const peak = (from: number, to: number) => profile.filter((p) => p.y <= from && p.y >= to).reduce((a, b) => (b.z > a.z ? b : a));
  // Fente à 58 mm sous l'origine (bas du visage raccourci, cages/head-m.ts).
  const upper = peak(-0.05, -0.058);
  const lower = peak(-0.0595, -0.075);
  const groove = profile.filter((p) => p.y < upper.y && p.y > lower.y).reduce((a, b) => (b.z < a.z ? b : a));

  it('un sillon net entre les lèvres : au moins 1 mm sous la lèvre inférieure', () => {
    expect(mm(lower.z - groove.z)).toBeGreaterThanOrEqual(1);
  });

  it('la lèvre inférieure, charnue, se tient 0 à 3 mm en retrait de la supérieure', () => {
    const back = mm(upper.z - lower.z);
    expect(back).toBeGreaterThanOrEqual(0);
    expect(back).toBeLessThanOrEqual(3);
  });

  it('un pli sous la lèvre inférieure, avant le menton', () => {
    const fold = profile.filter((p) => p.y < lower.y && p.y > -0.088).reduce((a, b) => (b.z < a.z ? b : a));
    // Le pli se creuse : le menton revient vers l'avant après lui, au lieu que la pente file droit vers le cou.
    const chin = profile.filter((p) => p.y < fold.y).reduce((a, b) => (b.z > a.z ? b : a));
    expect(mm(chin.z - fold.z)).toBeGreaterThan(0.2);
  });
});

describe('sourcils', () => {
  it('en léger relief : 0,4 à 1 mm au centre, rien 6 mm au-dessus', () => {
    const x = 0.025;
    // Centre du sourcil : là où le relief est le plus fort sur cette verticale.
    let best = { y: 0, h: 0 };
    for (let y = 0.015; y < 0.04; y += 0.0002) {
      const h = browRelief(x, y);
      if (h > best.h) best = { y, h };
    }
    expect(mm(best.h)).toBeGreaterThanOrEqual(0.4);
    expect(mm(best.h)).toBeLessThanOrEqual(1);
    expect(mm(browRelief(x, best.y + 0.006))).toBeLessThan(0.05);
  });

  it('le relief se voit sur la surface du front', () => {
    // Même verticale : le sourcil avance plus que le front juste au-dessus ne le ferait seul.
    const x = 0.025;
    let yc = 0;
    let h = 0;
    for (let y = 0.015; y < 0.04; y += 0.0002) if (browRelief(x, y) > h) [yc, h] = [y, browRelief(x, y)];
    const z0 = surfaceZ(x, yc);
    expect(headSdf(x, yc, z0 - 0.0001)).toBeLessThan(0);
    expect(headSdf(x, yc, z0 + h * 0.5)).toBeGreaterThan(-1e-4);
  });
});

describe('peau nuancée (visage en cage)', () => {
  const fm = FIGURE.m.face;
  /** Point de la surface de face en (x, y), où lire la teinte. */
  const at = (x: number, y: number): [number, number, number] => {
    for (let z = 0.13; z > 0.04; z -= 0.0001) if (skinSdf(x, y, z, fm) < 0) return [x, y, z];
    throw new Error('pas de peau');
  };
  const flush = (x: number, y: number) => skinTint(...at(x, y), fm)[0];
  const brow = (x: number, y: number) => skinTint(...at(x, y), fm)[1];
  /** Hauteur du milieu du sourcil sur la verticale x : là où il est le plus sombre. */
  const browY = (x: number) => {
    let best = { y: 0, t: -1 };
    for (let y = 0.015; y < 0.04; y += 0.0002) if (brow(x, y) > best.t) best = { y, t: brow(x, y) };
    return best;
  };

  it('lèvres rouges (≥ 0,8 au milieu de chacune), joues rosées (0,15 à 0,35 sur la pommette), front clair (≤ 0,05)', () => {
    expect(flush(0, -0.054)).toBeGreaterThanOrEqual(0.8);
    expect(flush(0.008, -0.062)).toBeGreaterThanOrEqual(0.8);
    const cheek = flush(0.042, -0.018);
    expect(cheek).toBeGreaterThanOrEqual(0.15);
    expect(cheek).toBeLessThanOrEqual(0.35);
    expect(flush(0, 0.06)).toBeLessThanOrEqual(0.05);
    expect(flush(0.02, 0.05)).toBeLessThanOrEqual(0.05);
  });

  it('sourcils : sombres à la tête (≥ 0,85), plus clairs vers la queue (≤ 0,5 au dernier quart)', () => {
    expect(browY(0.017).t).toBeGreaterThanOrEqual(0.85);
    expect(browY(0.0125 + 0.042 * 0.8).t).toBeLessThanOrEqual(0.5);
    expect(browY(0.035).t).toBeLessThan(browY(0.02).t);
  });

  it('bord des sourcils adouci : de 0,8 à 0,1 en 1,5 à 3 mm', () => {
    const x = 0.02;
    const { y } = browY(x);
    let y8 = NaN, y1 = NaN;
    for (let v = y; v < y + 0.01; v += 0.0001) {
      const t = brow(x, v);
      if (Number.isNaN(y8) && t < 0.8) y8 = v;
      if (Number.isNaN(y1) && t < 0.1) y1 = v;
    }
    expect(mm(y1 - y8)).toBeGreaterThanOrEqual(1.5);
    expect(mm(y1 - y8)).toBeLessThanOrEqual(3);
  });

  it('les sourcils ne sont plus une zone de cheveux : seuls les cheveux et le fond des narines le restent', () => {
    const { y } = browY(0.02);
    expect(headRegion(...at(0.02, y), fm)).toBe(REGION.skin);
    expect(headRegion(0, 0.12, 0, fm)).toBe(REGION.hair);
  });
});

describe('paupières', () => {
  it('un pli marqué sur la paupière supérieure, 3 mm au-dessus du bord', () => {
    // Au-dessus du milieu de l'œil (bord de la paupière à 6 mm au-dessus du centre, œil ouvert de 10 mm), la peau
    // creuse un pli : plus en retrait que la moyenne de ses voisines à 1,5 mm, alors qu'une paupière lisse est bombée.
    const x = EYE_C[0];
    const y = EYE_C[1] + 0.006 + 0.0032;
    const mid = surfaceZ(x, y);
    const around = (surfaceZ(x, y - 0.0015) + surfaceZ(x, y + 0.0015)) / 2;
    expect(mm(around - mid)).toBeGreaterThanOrEqual(0.1);
  });
});

describe('ligne des cils', () => {
  const pose = solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT));
  const F = headFrame(pose);
  const b = new MeshBuilder();
  buildLashes(b, F, 0);
  const n = b.positions.length / 3;
  const verts = Array.from({ length: n }, (_, i) => ({ l: toLocal(F, b.positions[i * 3]!, b.positions[i * 3 + 1]!, b.positions[i * 3 + 2]!), region: b.regions[i]! }));

  it('sombre, de la couleur des sourcils', () => {
    expect(new Set(verts.map((v) => v.region))).toEqual(new Set([REGION.hair]));
  });

  it('suit le bord de la paupière supérieure sur toute sa largeur, des deux côtés', () => {
    for (const s of [1, -1]) {
      const xs = verts.filter((v) => Math.sign(v.l[0]) === s).map((v) => Math.abs(v.l[0]));
      // L'ouverture va de 19,7 à 43,3 mm du milieu du visage.
      expect(mm(Math.min(...xs))).toBeLessThan(22);
      expect(mm(Math.max(...xs))).toBeGreaterThan(41);
    }
    for (const v of verts) expect(mm(Math.abs(v.l[1] - upperLid(Math.abs(v.l[0]))))).toBeLessThan(1.5);
  });

  it('ne mord pas sur le globe de l’œil', () => {
    for (const v of verts) {
      const [x, y, z] = v.l;
      expect(Math.hypot(Math.abs(x) - EYE_C[0], y - EYE_C[1], z - EYE_C[2])).toBeGreaterThan(0.012);
    }
  });

  it('légère : moins de 600 triangles', () => {
    expect(b.triangleCount).toBeLessThan(600);
  });
});

describe('globes des yeux, construits à part', () => {
  const pose = solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT));
  const F = headFrame(pose);
  const gaze = gazeFor(F);
  const b = new MeshBuilder();
  buildEyes(b, F, 0, gaze);
  const n = b.positions.length / 3;
  const verts = Array.from({ length: n }, (_, i) => {
    const l = toLocal(F, b.positions[i * 3]!, b.positions[i * 3 + 1]!, b.positions[i * 3 + 2]!);
    const c: [number, number, number] = [Math.sign(l[0]) * EYE_C[0], EYE_C[1], EYE_C[2]];
    const d = [l[0] - c[0], l[1] - c[1], l[2] - c[2]];
    const r = Math.hypot(d[0]!, d[1]!, d[2]!);
    const a = Math.acos(Math.min(1, (d[1]! * gaze[1] + d[2]! * gaze[2] + d[0]! * gaze[0]) / r));
    return { l, r, a, region: b.regions[i]! };
  });
  const of = (region: number) => verts.filter((v) => v.region === region).map((v) => v.a);

  it('deux sphères de 12 mm, centrées sur les yeux', () => {
    expect(verts.some((v) => v.l[0] > 0) && verts.some((v) => v.l[0] < 0)).toBe(true);
    for (const v of verts) expect(v.r).toBeCloseTo(0.012, 4);
  });

  it('pupille et iris parfaitement ronds : leurs bords sont des cercles autour du regard', () => {
    expect(Math.max(...of(REGION.pupil))).toBeCloseTo(0.2, 3);
    expect(Math.min(...of(REGION.iris))).toBeCloseTo(0.2, 3);
    expect(Math.max(...of(REGION.iris))).toBeCloseTo(0.5, 3);
    expect(Math.min(...of(REGION.eyeWhite))).toBeCloseTo(0.5, 3);
    // Assez de côtés pour qu'aucun angle ne se voie sur le portrait.
    expect(of(REGION.iris).filter((a) => Math.abs(a - 0.5) < 1e-3).length).toBeGreaterThanOrEqual(32);
  });

  it('le globe se voit dans l’ouverture des paupières : la peau ne le recouvre pas', () => {
    for (const s of [1, -1]) {
      const front: [number, number, number] = [s * EYE_C[0] + 0.012 * gaze[0], EYE_C[1] + 0.012 * gaze[1], EYE_C[2] + 0.012 * gaze[2]];
      expect(skinSdf(...front)).toBeGreaterThan(0);
      // La tête pleine (pour les lunettes) le compte toujours.
      expect(headSdf(front[0], front[1], front[2] - 0.001)).toBeLessThan(0);
    }
  });

  it('léger : moins de 1 500 triangles pour les deux', () => {
    expect(b.triangleCount).toBeLessThan(1500);
  });
});

describe('sans taches autour de la bouche (avatar.glb)', async () => {
  // Relevé sur le modèle exporté : la normale interpolée au centre de chaque triangle, contre la vraie.
  const io = await createIO();
  const doc = await io.readBinary(new Uint8Array(await readFile(new URL('../../src/assets/avatar.glb', import.meta.url))));
  const skin = doc.getRoot().listSkins()[0]!;
  const hi = skin.listJoints().findIndex((j) => j.getName() === 'head');
  const pose = solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT));
  const def = SKELETON.find((d) => d.bone === 'head')!;
  const B = pose.bases[def.bone];
  const J = pose.joints[def.from];
  const bone = new Matrix4().makeBasis(new Vector3(B.x.x, B.x.y, B.x.z), new Vector3(B.y.x, B.y.y, B.y.z), new Vector3(B.z.x, B.z.y, B.z.z)).setPosition(J.x, J.y, J.z);
  const M = bone.multiply(new Matrix4().fromArray(skin.getInverseBindMatrices()!.getElement(hi, []) as number[]));
  const rot = new Matrix4().extractRotation(M);
  const F = headFrame(pose);
  const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
  const [P, N, R, I] = [prim.getAttribute('POSITION')!, prim.getAttribute('NORMAL')!, prim.getAttribute('_REGION')!, prim.getIndices()!];
  const v = new Vector3();
  const loc = (i: number) => {
    v.fromArray(P.getElement(i, []) as number[]).applyMatrix4(M);
    return toLocal(F, v.x, v.y, v.z);
  };
  const nrm = (i: number) => {
    const w = new Vector3().fromArray(N.getElement(i, []) as number[]).applyMatrix4(rot).normalize();
    return new Vector3(w.dot(F.left), w.dot(F.axis), w.dot(F.face));
  };
  const grad = ([x, y, z]: [number, number, number]) => {
    // Au pas de l'export (1,5 mm dans le monde) : on juge les facettes du maillage, pas la finesse des plis.
    const h = 0.0015 / HEAD_SCALE;
    return new Vector3(headSdf(x + h, y, z) - headSdf(x - h, y, z), headSdf(x, y + h, z) - headSdf(x, y - h, z), headSdf(x, y, z + h) - headSdf(x, y, z - h)).divideScalar(2 * h);
  };
  const inMouth = ([x, y, z]: [number, number, number]) => Math.abs(x) < 0.032 && y < -0.048 && y > -0.085 && z > 0.07;
  const errors: number[] = [];
  for (let t = 0; t < I.getCount(); t += 3) {
    const tri = [I.getScalar(t), I.getScalar(t + 1), I.getScalar(t + 2)];
    if (!tri.every((i) => R.getScalar(i) === REGION.skin)) continue;
    const ps = tri.map(loc);
    if (!ps.every(inMouth)) continue;
    const c = [0, 1, 2].map((k) => (ps[0]![k]! + ps[1]![k]! + ps[2]![k]!) / 3) as [number, number, number];
    // Dans le pli entre les lèvres de la cage, plus fin que le pas, la distance n'en est plus une (sa pente tombe
    // sous 0,8) : la « vraie » normale n'y a pas de sens.
    const g = grad(c);
    if (g.length() < 0.8) continue;
    const n = nrm(tri[0]!).add(nrm(tri[1]!)).add(nrm(tri[2]!)).normalize();
    errors.push((n.angleTo(g) * 180) / Math.PI);
  }
  errors.sort((a, b) => a - b);

  it('assez de triangles pour juger', () => {
    expect(errors.length).toBeGreaterThan(200);
  });

  // Visage en cage : quelques triangles aux coins de la bouche s'écartent jusqu'à 15° sans tache visible.
  it('la lumière suit la forme : écart de normale ≤ 5° sur 90 % des triangles, ≤ 20° partout', () => {
    expect(errors[Math.floor(errors.length * 0.9)]!).toBeLessThanOrEqual(5);
    expect(errors[errors.length - 1]!).toBeLessThanOrEqual(20);
  });
});
