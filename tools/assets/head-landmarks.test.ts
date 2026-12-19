/**
 * Proportions des visages modelés sur leur cage (cages/head-m.ts, cages/head-f.ts) : repères d'un visage d'adulte,
 * homme et femme, mesurés sur la surface (repère de la tête, en mètres, taille réelle). Les fourchettes encadrent des
 * moyennes anthropométriques.
 */
import { describe, expect, it } from 'vitest';
import { cap, EYE_C, face, headSdf, helmet, skinSdf } from './head.ts';

import { FIGURE, type FaceShape } from './figure.ts';

const f = FIGURE.m.face;
const sd = (x: number, y: number, z: number) => headSdf(x, y, z, f);

/** Premier point de peau en venant de l'avant, sur la droite (x, y). */
function surfaceZ(x: number, y: number, from = 0.16, sdf = sd) {
  const sd = sdf;
  let hi = from;
  for (let z = from; z > -0.2; z -= 0.0005) {
    if (sd(x, y, z) < 0) {
      let lo = z;
      for (let i = 0; i < 25; i++) {
        const m = (lo + hi) / 2;
        if (sd(x, y, m) < 0) lo = m;
        else hi = m;
      }
      return lo;
    }
    hi = z;
  }
  return NaN;
}

const mm = (v: number) => Math.round(v * 10000) / 10;

/** Fourchettes de chaque visage (mm). */
const RANGES = {
  homme: { tip: [118, 126], length: [114, 121], chin: [0, 6], cheeks: [64, 70], jaw: [50, 56], mouth: [24, 28], eyes: [9, 11.5], cheekX: 0.05, hollow: [0, 1.5] },
  // La joue se lit à 45 mm de l'axe chez la femme : à 50 mm, sa mâchoire plus fine de 10 % y tourne déjà vers l'arrière.
  // Ses joues, plus pleines, peuvent passer un peu devant la droite pommette-mâchoire.
  femme: { tip: [115, 122], length: [110, 118], chin: [0, 7], cheeks: [61, 67], jaw: [45, 51], mouth: [23, 27], eyes: [10, 12], cheekX: 0.045, hollow: [-1, 1.5] },
} as const;

const within = (v: number, [lo, hi]: readonly [number, number]) => {
  expect(v).toBeGreaterThanOrEqual(lo);
  expect(v).toBeLessThanOrEqual(hi);
};

describe.each([
  ['homme', FIGURE.m.face],
  ['femme', FIGURE.f.face],
] as const)('visage : %s', (name, face: FaceShape) => {
  const R = RANGES[name];
  const at = (x: number, y: number) => surfaceZ(x, y, 0.16, (px, py, pz) => headSdf(px, py, pz, face));
  const forward = (y0: number, y1: number) => {
    let best = -Infinity;
    for (let y = y0; y <= y1; y += 0.0005) best = Math.max(best, at(0, y));
    return best;
  };
  const widestOf = (y: number, z0: number, z1: number) => {
    let best = 0;
    for (let z = z0; z <= z1; z += 0.002)
      for (let x = 0.1; x > best; x -= 0.0003)
        if (headSdf(x, y, z, face) < 0) {
          best = x;
          break;
        }
    return best;
  };
  const glabella = at(0, 0.03);

  it('glabelle avancée de 100 à 112 mm, racine du nez creusée d’au moins 5 mm dessous', () => {
    within(mm(glabella), [100, 112]);
    expect(mm(glabella - at(0, 0.019))).toBeGreaterThanOrEqual(5);
  });

  it('pointe du nez', () => within(mm(forward(-0.04, -0.015)), R.tip));

  // Tom (17/12) : le visage d'abord tiré de la moyenne (118 à 126 mm) faisait trop allongé.
  it('de la racine du nez au bas du menton', () => {
    let low = 0;
    for (let y = -0.08; y > -0.14; y -= 0.0005) if (at(0, y) >= 0.07) low = y;
    within(mm(0.019 - low), R.length);
  });

  it('menton franc, en retrait de la lèvre inférieure', () => within(mm(forward(-0.068, -0.06) - forward(-0.094, -0.078)), R.chin));

  it('pommettes (demi-largeur)', () => within(mm(widestOf(-0.005, 0.01, 0.07)), R.cheeks));

  it('angles de la mâchoire (demi-largeur)', () => within(mm(widestOf(-0.075, -0.03, 0.05)), R.jaw));

  it('bouche (demi-largeur)', () => {
    // La ligne entre les lèvres (le point le plus creux entre elles, suivi vers les coins : elle n'est pas droite) :
    // la peau y recule d'au moins 0,8 mm par rapport à 4 mm au-dessus et au-dessous.
    let slit = -0.06;
    for (let y = -0.066; y < -0.052; y += 0.0002) if (at(0, y) < at(0, slit)) slit = y;
    let edge = 0;
    for (let x = 0; x < 0.04; x += 0.0005) {
      let line = slit;
      for (let y = slit - 0.002; y <= slit + 0.002; y += 0.0002) if (at(x, y) < at(x, line)) line = y;
      const drop = Math.min(at(x, line + 0.004), at(x, line - 0.004)) - at(x, line);
      if (drop > 0.0008) edge = x;
      slit = line;
    }
    within(mm(edge), R.mouth);
  });

  // Tom (17/12) : le visage creusé faisait émacié ; la joue reste pleine, à peine creusée sous la pommette.
  it('joue pleine sous la pommette, autour de la droite pommette-mâchoire', () => {
    const top = at(R.cheekX, -0.012);
    const low = at(R.cheekX, -0.065);
    within(mm((top + low) / 2 - at(R.cheekX, -0.0385)), R.hollow);
  });

  it('yeux ouverts entre les paupières, au milieu de l’œil', () => {
    // Hauteur où, vu de face, on voit le globe de l'œil (et non la peau des paupières).
    let open = 0;
    for (let y = -0.01; y < 0.03; y += 0.0001) {
      const z = at(EYE_C[0], y);
      if (Math.hypot(y - EYE_C[1], z - EYE_C[2]) < 0.0123) open += 0.0001;
    }
    within(mm(open), R.eyes);
  });
});

describe('lèvres de la femme', () => {
  it('lèvre inférieure plus pleine : son rouge 15 % plus haut que chez l’homme', () => {
    expect(FIGURE.f.face.features!.lipRed.down).toBeGreaterThanOrEqual(1.15 * FIGURE.m.face.features!.lipRed.down);
    // Sur la cage aussi : de la fente au bas de la lèvre inférieure (le bas du visage de la femme, plus court, resserre
    // tout de 0,85 / 0,9 : la lèvre doit gagner 15 % malgré lui).
    const height = (face: FaceShape) => face.lipsCage![2]![0]![1] - face.lipsCage![0]![0]![1];
    expect(height(FIGURE.f.face)).toBeGreaterThanOrEqual(1.15 * height(FIGURE.m.face) * 0.94);
  });
});

describe('sous le casque et la casquette', () => {
  // Là où la coiffure passe devant le front ou les tempes, la peau reste 3 mm en retrait.
  for (const [name, gear] of [['casque', helmet], ['casquette', cap]] as const)
    it(`${name} : front et tempes jamais à moins de 3 mm de son avant`, () => {
      for (let x = 0; x <= 0.06; x += 0.01)
        for (let y = 0.055; y <= 0.11; y += 0.005) { // au-dessus du bord de la coque (≈ 45 mm), qui vient au ras de la peau
          let front = NaN;
          for (let z = 0.2; z > 0; z -= 0.0005)
            if (gear(x, y, z) < 0) {
              front = z;
              break;
            }
          const skin = surfaceZ(x, y, 0.16, (px, py, pz) => headSdf(px, py, pz, f, gear)); // cheveux écrasés dessous
          if (Number.isNaN(front) || front < skin - 0.002) continue; // sous le bord de la coque : la peau est dégagée
          expect(mm(front - skin), `x ${mm(x)} y ${mm(y)}`).toBeGreaterThanOrEqual(3);
        }
    });
});

describe('surface continue', () => {
  it('pas de saut de distance du cou au sommet du crâne', () => {
    for (const [x, z] of [[0, -0.06], [0.04, -0.03], [0.05, 0.02], [0, 0.06]] as const) {
      let prev = skinSdf(x, -0.14, z, f);
      for (let y = -0.1395; y < 0.13; y += 0.0005) {
        const d = skinSdf(x, y, z, f);
        expect(Math.abs(d - prev), `x ${x} z ${z} y ${mm(y)}`).toBeLessThan(0.0006);
        prev = d;
      }
    }
  });
});

describe('cheveux en volume', () => {
  /** Dernier point dedans en revenant du centre du crâne le long de `d` (repère de la tête). */
  const reach = (sdf: (x: number, y: number, z: number) => number, d: [number, number, number]) => {
    const c = [0, 0.03, -0.01];
    for (let r = 0.2; r > 0; r -= 0.0002) if (sdf(c[0]! + d[0] * r, c[1]! + d[1] * r, c[2]! + d[2] * r) < 0) return r;
    return NaN;
  };
  const dir = (el: number, az: number): [number, number, number] => {
    const e = (el * Math.PI) / 180, a = (az * Math.PI) / 180;
    return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  };
  const thickness = (el: number, az: number, gear?: (x: number, y: number, z: number) => number) =>
    mm(reach((x, y, z) => skinSdf(x, y, z, f, gear), dir(el, az)) - reach((x, y, z) => face(x, y, z, f), dir(el, az)));

  it('du volume sur le dessus (14 à 20 mm) et devant (9 à 16 mm), courts sur les côtés (3 à 7 mm)', () => {
    for (const az of [0, 60, 120, 180]) expect(thickness(75, az), `dessus, az ${az}`).toBeGreaterThanOrEqual(14);
    expect(thickness(75, 0)).toBeLessThanOrEqual(20);
    expect(thickness(40, 0), 'devant').toBeGreaterThanOrEqual(9);
    expect(thickness(40, 0), 'devant').toBeLessThanOrEqual(16);
    expect(thickness(25, 90), 'côté').toBeGreaterThanOrEqual(3);
    expect(thickness(25, 90), 'côté').toBeLessThanOrEqual(7);
  });

  for (const [name, gear] of [['casque', helmet], ['casquette', cap]] as const)
    it(`sous ${name === 'casque' ? 'le casque' : 'la casquette'} : écrasés, 1 mm au moins sous sa surface`, () => {
      for (let el = 0; el <= 90; el += 10)
        for (let az = 0; az <= 180; az += 15) {
          const d = dir(el, az);
          const bare = reach((x, y, z) => face(x, y, z, f), d);
          // La coiffure couvre la peau ici (plus de 2 mm dedans) ; ailleurs, les cheveux sont libres.
          if (!(gear(d[0] * bare, 0.03 + d[1] * bare, -0.01 + d[2] * bare) < -0.002)) continue;
          const outer = reach(gear, d);
          const hair = reach((x, y, z) => skinSdf(x, y, z, f, gear), d);
          expect(mm(outer - hair), `él ${el} az ${az}`).toBeGreaterThanOrEqual(1);
        }
    });
});
