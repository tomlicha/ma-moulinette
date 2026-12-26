/**
 * Les têtes modelées des deux personnages (heads/) une fois dans le jeu : proportions d'un visage d'adulte, peinture,
 * yeux, coupe sous le casque et la casquette. Tout dans le repère de la tête, en mètres d'une tête réelle.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { BIND_CRANK, solvePose, solveTorsoAngle } from '../../src/render/riders/rider-pose.ts';
import { BIKE_FIT } from './bike.ts';
import { FIGURE, type FaceShape } from './figure.ts';
import { buildEyes, cap, EYE_C, GAZE_UP, gazeFor, hairCover, hairPoints, headFrame, headSdf, helmetCover, skinPaint, skinSdf, toLocal } from './head.ts';
import { HEADS, type HeadPart } from './heads/heads.ts';
import { MeshBuilder } from './mesh.ts';
import { nearestOnMesh } from './mesh-sdf.ts';

const mm = (v: number) => Math.round(v * 10000) / 10;

/** Premier point de peau en venant de l'avant, sur la droite (x, y). */
function surfaceZ(x: number, y: number, f: FaceShape) {
  let hi = 0.16;
  for (let z = hi; z > -0.2; z -= 0.0005) {
    if (skinSdf(x, y, z, f) < 0) {
      let lo = z;
      for (let i = 0; i < 20; i++) {
        const m = (lo + hi) / 2;
        if (skinSdf(x, y, m, f) < 0) lo = m;
        else hi = m;
      }
      return lo;
    }
    hi = z;
  }
  return NaN;
}

/** Arêtes d'un maillage partagées par un nombre impair de triangles : des trous. */
function openEdges({ indices }: HeadPart) {
  const count = new Map<string, number>();
  for (let t = 0; t < indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = indices[t + k]!, b = indices[t + ((k + 1) % 3)]!;
      const key = `${Math.min(a, b)}_${Math.max(a, b)}`;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  return [...count.values()].filter((n) => n % 2).length;
}

/** Six fois le volume signé : positif quand les triangles tournent face vers l'extérieur. */
function signedVolume({ positions: p, indices: I }: HeadPart) {
  let v = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t]! * 3, I[t + 1]! * 3, I[t + 2]! * 3];
    v +=
      p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) -
      p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) +
      p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return v;
}

describe.each([
  ['homme', FIGURE.m.face],
  ['femme', FIGURE.f.face],
] as const)('tête : %s', (_name, f: FaceShape) => {
  const asset = HEADS[f.head];
  // La distance à la peau se calcule au premier appel, en plusieurs dizaines de secondes quand toute la suite tourne.
  beforeAll(() => void skinSdf(0, 0, 0, f), 240_000);
  const front = (y: number) => surfaceZ(0, y, f);
  const forward = (y0: number, y1: number) => {
    let best = -Infinity;
    for (let y = y0; y <= y1; y += 0.001) best = Math.max(best, front(y));
    return best;
  };

  it('la peau du modèle est fermée, tournée vers l’extérieur', () => {
    expect(openEdges(asset.skin)).toBe(0);
    expect(signedVolume(asset.skin)).toBeGreaterThan(0);
  });

  it('nez saillant, menton en retrait, de la taille d’un visage d’adulte', () => {
    const tip = forward(-0.035, -0.01);
    expect(mm(tip)).toBeGreaterThanOrEqual(120);
    expect(mm(tip)).toBeLessThanOrEqual(136);
    expect(mm(tip - front(0.006))).toBeGreaterThanOrEqual(10);
    // Le menton est là, à 100 mm sous l'origine au plus bas, sans dépasser le nez.
    const chin = forward(-0.1, -0.082);
    expect(mm(chin)).toBeGreaterThanOrEqual(90);
    expect(chin).toBeLessThan(tip - 0.012);
  });

  it('les yeux sont ouverts : le globe se voit entre les paupières', () => {
    for (const s of [1, -1]) {
      const z = EYE_C[2] + f.eye.radius;
      expect(skinSdf(s * f.eye.x, EYE_C[1], z + 0.0005, f)).toBeGreaterThan(0);
      // La tête pleine (pour les lunettes) le compte toujours.
      expect(headSdf(s * f.eye.x, EYE_C[1], z - 0.001, f)).toBeLessThan(0);
    }
  });

  it('la surface ne saute pas du cou au sommet du crâne', () => {
    for (const [x, z] of [[0, -0.06], [0.04, -0.03], [0.05, 0.02], [0, 0.06]] as const) {
      let prev = skinSdf(x, -0.14, z, f);
      for (let y = -0.1395; y < 0.13; y += 0.0005) {
        const d = skinSdf(x, y, z, f);
        expect(Math.abs(d - prev), `x ${x} z ${z} y ${mm(y)}`).toBeLessThan(0.0012);
        prev = d;
      }
    }
  });

  /** Peinture (écart à la couleur de la peau, rouge puis vert) au point de la surface vu de face en (x, y). */
  const paintAt = (x: number, y: number) => skinPaint(x, y, surfaceZ(x, y, f), f);
  /** Le plus sombre sur la verticale : le sourcil. */
  const darkest = (x: number, from: number, to: number) => {
    let best = 1;
    for (let y = from; y <= to; y += 0.001) best = Math.min(best, paintAt(x, y)[0]);
    return best;
  };

  it('sourcils peints bien plus sombres que le front', () => {
    for (const s of [1, -1]) expect(darkest(s * 0.026, 0.018, 0.036)).toBeLessThan(-0.6);
    expect(Math.abs(paintAt(0.02, 0.055)[0])).toBeLessThan(0.3);
  });

  it('lèvres plus rouges que la peau', () => {
    let red = 0;
    for (let y = -0.075; y <= -0.045; y += 0.001) {
      const [r, g] = paintAt(0.006, y);
      if (r - g > 0.08) red++;
    }
    expect(red).toBeGreaterThanOrEqual(5);
  });

  it('la peinture s’efface loin du modèle : le cou du corps garde la couleur de la peau', () => {
    for (const c of skinPaint(0, -0.17, 0.05, f)) expect(Math.abs(c)).toBeLessThan(1e-9);
  });

  // Là où la coiffure passe devant le front ou les tempes, la peau reste 3 mm en retrait.
  // La coque sans ses aérations : par elles on voit la tête, comme sur un vrai casque.
  for (const [name, gear] of [['casque', helmetCover], ['casquette', (x: number, y: number, z: number) => cap(x, y, z, f)]] as const)
    it(`${name} : front et tempes jamais à moins de 3 mm de son avant`, () => {
      for (let x = 0; x <= 0.06; x += 0.01)
        for (let y = 0.055; y <= 0.11; y += 0.005) {
          let outer = NaN;
          for (let z = 0.2; z > 0; z -= 0.0005)
            if (gear(x, y, z) < 0) {
              outer = z;
              break;
            }
          const skin = surfaceZ(x, y, f);
          if (Number.isNaN(outer) || Number.isNaN(skin) || outer < skin - 0.002) continue; // sous le bord : la peau est dégagée
          expect(mm(outer - skin), `x ${mm(x)} y ${mm(y)}`).toBeGreaterThanOrEqual(3);
        }
    });

  for (const [name, gear] of [['casque', hairCover], ['casquette', (x: number, y: number, z: number) => cap(x, y, z, f)]] as const)
    it(`${name} : les cheveux couverts se rabattent sous la coque, sans entrer dans la tête`, () => {
      const free = hairPoints(f);
      const worn = hairPoints(f, gear);
      const near = nearestOnMesh(asset.skin);
      let moved = 0;
      worn.forEach((p, i) => {
        if (p.every((v, c) => v === free[i]![c])) return;
        moved++;
        const under = gear(...p) <= -0.0031;
        const flat = near(...p).distance <= 0.0012;
        expect(under || flat, `${p}`).toBe(true);
      });
      expect(moved).toBeGreaterThan(200);
    });

  it('a une coupe tournée vers l’extérieur, plus haute que le crâne', () => {
    const top = (part: HeadPart) => Math.max(...Array.from({ length: part.positions.length / 3 }, (_, i) => part.positions[i * 3 + 1]!));
    expect(top(asset.hair)).toBeGreaterThan(top(asset.skin) + 0.005);
  });
});

describe.each([
  ['homme', FIGURE.m.face],
  ['femme', FIGURE.f.face],
] as const)('globes des yeux : %s', (_name, f: FaceShape) => {
  const F = headFrame(solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT)));
  const gaze = gazeFor(F);
  const b = new MeshBuilder();
  buildEyes(b, F, 0, gaze, f);
  const verts = Array.from({ length: b.positions.length / 3 }, (_, i) => {
    const l = toLocal(F, b.positions[i * 3]!, b.positions[i * 3 + 1]!, b.positions[i * 3 + 2]!);
    const d = [l[0] - Math.sign(l[0]) * f.eye.x, l[1] - EYE_C[1], l[2] - EYE_C[2]];
    const r = Math.hypot(d[0]!, d[1]!, d[2]!);
    const a = Math.acos(Math.min(1, (d[0]! * gaze[0] + d[1]! * gaze[1] + d[2]! * gaze[2]) / r));
    return { l, r, a, region: b.regions[i]!, paint: b.paint.slice(i * 3, i * 3 + 3) };
  });
  const of = (region: number) => verts.filter((v) => v.region === region).map((v) => v.a);

  it('regarde devant : les iris ne filent pas sous les paupières, tête penchée sur le vélo', () => {
    expect(gaze[1] / gaze[2]).toBeLessThanOrEqual(GAZE_UP + 1e-9);
    expect(gaze[1] / gaze[2]).toBeGreaterThanOrEqual(-0.12);
  });

  it('deux sphères, au rayon de la tête, coiffées d’un point de lumière', () => {
    expect(verts.some((v) => v.l[0] > 0) && verts.some((v) => v.l[0] < 0)).toBe(true);
    for (const v of verts) {
      expect(v.r).toBeGreaterThan(f.eye.radius - 1e-5);
      expect(v.r).toBeLessThan(f.eye.radius + 0.0005);
    }
  });

  it('pupille et iris parfaitement ronds, l’iris peint', () => {
    expect(Math.min(...of(REGION.iris))).toBeCloseTo(Math.max(...of(REGION.pupil)), 3);
    expect(Math.max(...of(REGION.iris))).toBeCloseTo(f.eye.iris, 3);
    expect(verts.filter((v) => v.region === REGION.iris).some((v) => v.paint.some((c) => Math.abs(c) > 0.2))).toBe(true);
  });

  it('léger : moins de 1 800 triangles pour les deux', () => {
    expect(b.triangleCount).toBeLessThan(1800);
  });
});
