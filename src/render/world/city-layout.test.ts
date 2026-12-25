import { describe, expect, it } from 'vitest';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import { bayCount, kindOf, partsOf, streetFace, type PartName, type Placement, type Site } from './city-layout';

const b = (o: Partial<CityBuilding> = {}): CityBuilding => ({ x: 0, z: 0, w: 22, d: 12, angle: 0, wallM: 9.5, wall: -1, flat: false, ...o });
/** Terrain plat ; la route le long de x, à z = 20 (devant la face +z). */
const flatSite: Site = { groundAt: () => 0, baseY: -0.5, distToRoad: (_x, z) => Math.abs(z - 20) };
const of = (list: Placement[], part: PartName) => list.filter((p) => p.part === part);

describe('les volumes d’un immeuble de Montréal', () => {
  it('classe : maison basse, plex, grand immeuble', () => {
    expect(kindOf(b({ wallM: 6 }))).toBe('house');
    expect(kindOf(b())).toBe('plex');
    expect(kindOf(b({ wallM: 20, flat: true }))).toBe('block');
    expect(kindOf(b({ w: 60, d: 30, flat: true }))).toBe('block');
  });

  it('coupe une façade en logements de 6 à 9 m', () => {
    for (const w of [12, 22, 71.5, 150]) {
      expect(w / bayCount(w)).toBeGreaterThanOrEqual(6);
      expect(w / bayCount(w)).toBeLessThanOrEqual(9);
    }
    expect(bayCount(4)).toBe(1);
  });

  it('choisit la façade la plus proche de la route', () => {
    expect(streetFace(b(), flatSite.distToRoad)).toBe(0);
    expect(streetFace(b(), (x) => Math.abs(x + 30))).toBe(3);
  });

  it('un plex : un mur par logement, un toit plat à corniche, sans pignon', () => {
    const p = partsOf(b(), flatSite);
    expect(of(p, 'wall')).toHaveLength(3);
    expect(of(p, 'gable')).toHaveLength(0);
    expect(of(p, 'trim')).toHaveLength(12); // par logement : soubassement, toit, corniche et sa moulure
    expect(of(p, 'windows').length).toBeGreaterThanOrEqual(3 * 3 * 2); // devant et derrière, à chaque étage
  });

  it('réserve le pignon aux maisons basses', () => {
    const p = partsOf(b({ wallM: 6, w: 10 }), flatSite);
    expect(of(p, 'wall')).toHaveLength(1);
    expect(of(p, 'gable')).toHaveLength(1);
  });

  it('pose chaque logement sur son propre sol', () => {
    const p = partsOf(b(), { ...flatSite, groundAt: (x) => x * 0.1, baseY: -2 });
    const tops = of(p, 'wall').map((w) => w.y + w.sy);
    expect(new Set(tops.map((t) => t.toFixed(1))).size).toBe(3);
  });

  it('est reproductible', () => {
    expect(partsOf(b(), flatSite)).toEqual(partsOf(b(), flatSite));
  });
});

describe('les détails sur rue', () => {
  it('un plex de trois étages : deux portes, un escalier et un balcon par logement', () => {
    const p = partsOf(b(), flatSite);
    expect(of(p, 'door')).toHaveLength(6);
    expect(of(p, 'stair')).toHaveLength(3);
    expect(of(p, 'balcony')).toHaveLength(3);
  });

  it('un seul étage : ni escalier ni porte à l’étage', () => {
    const p = partsOf(b({ wallM: 3.5, flat: true }), flatSite);
    expect(of(p, 'stair')).toHaveLength(0);
    expect(of(p, 'door')).toHaveLength(3);
    expect(of(p, 'door').every((d) => d.y < 0.3)).toBe(true);
  });

  it('pas d’escalier quand la façade touche presque la route', () => {
    // La façade +z est à z = 6 ; la route à z = 13 : 7 m.
    const p = partsOf(b(), { ...flatSite, distToRoad: (_x, z) => Math.abs(z - 13) });
    expect(of(p, 'stair')).toHaveLength(0);
    expect(of(p, 'door')).toHaveLength(3);
  });

  it('pose les escaliers au sol de leur logement', () => {
    const site = { ...flatSite, groundAt: (x: number) => x * 0.1, baseY: -2 };
    const stairs = of(partsOf(b(), site), 'stair');
    expect(stairs).toHaveLength(3);
    for (const s of stairs) expect(Math.abs(s.y - site.groundAt(s.x))).toBeLessThan(0.3);
  });

  it('donne à un grand immeuble une entrée sur la rue', () => {
    const doors = of(partsOf(b({ w: 40, d: 30, wallM: 20, flat: true }), flatSite), 'door');
    expect(doors).toHaveLength(1);
    expect(doors[0]!.z).toBeGreaterThan(14.9);
  });

  it('met les portes sur la façade qui regarde la route', () => {
    const p = partsOf(b(), { ...flatSite, distToRoad: (x) => Math.abs(x + 30) });
    expect(of(p, 'door').length).toBeGreaterThan(0);
    for (const d of of(p, 'door')) expect(d.x).toBeLessThan(-10.9);
  });
});

describe('le relief des façades', () => {
  it('garde le haut des fenêtres sous la corniche, quelle que soit la hauteur', () => {
    for (const wallM of [3, 5, 7.5, 8.5, 9.5, 10.5, 12.5, 20]) {
      const p = partsOf(b({ wallM, flat: true }), flatSite);
      for (const w of of(p, 'windows')) expect(w.y + 1.6 * w.sy, `${wallM} m`).toBeLessThanOrEqual(wallM - 0.5);
    }
  });

  it('peint les escaliers : noirs pour les uns, blancs pour les autres', () => {
    const colours = new Set(Array.from({ length: 30 }, (_, i) => of(partsOf(b({ x: i * 40 }), flatSite), 'stair')[0]!.color));
    expect(colours.size).toBe(2);
  });

  it('abrite l’entrée d’un grand immeuble sous un auvent', () => {
    const p = partsOf(b({ w: 40, d: 30, wallM: 20, flat: true }), flatSite);
    expect(of(p, 'trim').some((t) => t.z > 15.3 && t.y > 2.7 && t.sx <= 4)).toBe(true);
  });
});

describe('le soubassement de pierre', () => {
  it('remplace le bas du mur au lieu de le doubler (ni rebord crénelé ni faces confondues)', () => {
    for (const [o, stone] of [[{}, 0.55], [{ w: 40, d: 30, wallM: 20, flat: true }, 20 / 6]] as const) {
      const p = partsOf(b(o), flatSite);
      for (const w of of(p, 'wall')) expect(w.y).toBeCloseTo(stone);
      const base = of(p, 'trim').filter((t) => t.y === flatSite.baseY);
      expect(base.length).toBeGreaterThan(0);
      for (const t of base) expect([t.y + t.sy, t.sz]).toEqual([expect.closeTo(stone), o && 'd' in o ? 30 : 12]);
    }
  });
});

describe('les longs pavillons', () => {
  const long = b({ w: 71, d: 20, wallM: 16, flat: true });
  const pilasters = () => of(partsOf(long, flatSite), 'trim').filter((t) => t.sx <= 0.8 && t.sy > 8);

  it('sont rythmés de pilastres sur chaque face', () => {
    expect(pilasters().length).toBeGreaterThanOrEqual(14);
  });

  it('n’en posent aucun devant l’entrée', () => {
    for (const t of pilasters().filter((p) => p.z > 9)) expect(Math.abs(t.x)).toBeGreaterThan(1.2);
  });

  it('ont un bandeau clair au-dessus du rez-de-chaussée', () => {
    const floorM = 16 / 5;
    expect(of(partsOf(long, flatSite), 'trim').some((t) => Math.abs(t.y - (floorM - 0.15)) < 0.01 && t.sx > 71)).toBe(true);
  });
});

describe('un grand immeuble d’un seul étage', () => {
  it('garde un mur de brique, sans pilastre ni bandeau écrasés', () => {
    const p = partsOf(b({ w: 40, d: 30, wallM: 4, flat: true }), flatSite);
    expect(of(p, 'wall')[0]!.sy).toBeGreaterThan(3);
    for (const piece of p) expect(piece.sy, piece.part).toBeGreaterThan(0.1);
    expect(of(p, 'trim').filter((t) => t.sx <= 0.8)).toHaveLength(0);
  });
});

describe('les jardins devant les plex', () => {
  const lawns = (p: Placement[]) => p.filter((i) => i.part === 'lawn');
  const closes = (p: Placement[]) => p.filter((i) => i.part === 'fence' || i.part === 'hedge');

  it('une pelouse et sa clôture par logement quand l’immeuble est reculé, sans toucher au trottoir', () => {
    const p = partsOf(b(), flatSite); // façade à 14 m de l'axe
    expect(lawns(p)).toHaveLength(3);
    expect(closes(p)).toHaveLength(3);
    expect(new Set(closes(p).map((i) => i.part)).size).toBe(1);
    for (const [k, i] of lawns(p).entries()) {
      expect(i.sz).toBeGreaterThanOrEqual(1.5);
      expect(20 - (i.z + i.sz)).toBeGreaterThanOrEqual(7.6);
      expect(closes(p)[k]!.z).toBeCloseTo(i.z + i.sz); // la clôture au bord de la pelouse
      expect(closes(p)[k]!.sz).toBe(1); // son épaisseur ne s'étire pas avec le jardin
    }
  });

  it('descend jusqu’au trottoir devant un immeuble assez près, sans dépasser 6 m', () => {
    expect(lawns(partsOf(b(), { ...flatSite, distToRoad: (_x, z) => Math.abs(z - 18) }))[0]!.sz).toBeCloseTo(12 - 7.6 - 0.2);
    expect(lawns(partsOf(b(), { ...flatSite, distToRoad: (_x, z) => Math.abs(z - 40) }))[0]!.sz).toBe(6);
  });

  it('s’arrête là où le terrain monte ou descend', () => {
    const p = partsOf(b(), { ...flatSite, groundAt: (_x, z) => (z > 9 ? 1 : 0) });
    for (const i of lawns(p)) expect(i.z + i.sz).toBeLessThanOrEqual(9 + 1e-9);
  });

  it('aucun sur la rue quand la façade est à 9 m de l’axe', () => {
    expect(lawns(partsOf(b(), { ...flatSite, distToRoad: (_x, z) => Math.abs(z - 15) }))).toHaveLength(0);
  });

  it('un immeuble de biais ne mord jamais sur le trottoir', () => {
    for (const angle of [0.1, 0.3, -0.25]) {
      for (const i of lawns(partsOf(b({ angle }), flatSite))) {
        for (const along of [-i.sx / 2, i.sx / 2]) {
          const z = i.z + along * -Math.sin(i.yaw) + i.sz * Math.cos(i.yaw);
          expect(20 - z).toBeGreaterThanOrEqual(7.55);
        }
      }
    }
  });

  it('ni devant un grand immeuble ni devant une maison', () => {
    expect(lawns(partsOf(b({ wallM: 20, flat: true }), flatSite))).toHaveLength(0);
    expect(lawns(partsOf(b({ wallM: 6 }), flatSite))).toHaveLength(0);
  });
});

describe('les devantures et les murales changent la façade', () => {
  const near = { ...flatSite, distToRoad: (_x: number, z: number) => Math.abs(z - 16) };
  /** Sur la façade sur rue (z = 6), entre x = from et x = to. */
  const front = (list: Placement[], from: number, to: number) => list.filter((p) => p.z > 5.8 && p.x > from && p.x < to);

  it('une devanture : ni porte, ni escalier, ni jardin, ni fenêtre au rez-de-chaussée devant elle', () => {
    const bare = partsOf(b(), near);
    const shop = partsOf(b(), { ...near, dressing: { shops: [{ kind: 'cafe', face: 0, from: -11, to: -6 }] } });
    for (const part of ['door', 'stair', 'lawn'] as const) {
      expect(of(front(bare, -11, -4), part).length, part).toBeGreaterThan(0);
      expect(of(front(shop, -11, -4), part), part).toEqual([]);
    }
    const low = (list: Placement[]) => of(front(list, -11, -4), 'windows').filter((w) => w.y < 2.8);
    expect(low(bare).length).toBeGreaterThan(0);
    expect(low(shop)).toEqual([]);
    // Les autres logements gardent les leurs, et les étages leurs fenêtres.
    expect(of(front(shop, 4, 11), 'door').length).toBeGreaterThan(0);
    expect(of(front(shop, -11, -4), 'windows').filter((w) => w.y > 2.8).length).toBeGreaterThan(0);
    const [sign, ...more] = of(shop, 'shopCafe');
    expect(more).toEqual([]);
    expect(sign).toMatchObject({ x: -8.5, y: 0, z: 6 });
  });

  it('une murale : son mur est sans fenêtres ni pilastres, et porte la peinture, juste devant lui', () => {
    const tall = b({ wallM: 16, flat: true });
    const bare = partsOf(tall, flatSite);
    const painted = partsOf(tall, { ...flatSite, dressing: { mural: { face: 1, design: 2 } } });
    const side = (list: Placement[], part: PartName) => of(list, part).filter((p) => p.x > 10.9);
    expect(side(bare, 'windows').length).toBeGreaterThan(0);
    expect(side(painted, 'windows')).toEqual([]);
    expect(of(painted, 'trim').filter((p) => p.sx < 1 && p.x > 11.01)).toEqual([]);
    const [m] = of(painted, 'mural2');
    // Devant le bandeau du rez-de-chaussée, qui sinon la barrerait.
    expect(m!.x).toBeGreaterThan(11.16);
    expect(m!.x).toBeLessThan(11.3);
    expect(m!.sx).toBeGreaterThan(8);
    expect(m!.sy).toBeGreaterThan(8);
    expect(m!.sy).toBeLessThan(16);
  });
});

describe('l’hiver sur les façades', () => {
  const block = [b(), b({ x: 40 }), b({ x: 80 }), b({ x: 120 }), b({ x: 160 }), b({ x: 200 }), b({ x: 240 }), b({ x: 280 })];
  const near = { ...flatSite, distToRoad: (_x: number, z: number) => Math.abs(z - 16) };
  const all = (snowy: boolean) => block.flatMap((o) => partsOf(o, { ...near, snowy }));

  it('n’ajoute rien hors saison', () => {
    expect(of(all(false), 'lights')).toEqual([]);
    expect(of(all(false), 'snowman')).toEqual([]);
    expect(all(true).filter((p) => p.part !== 'lights' && p.part !== 'snowman')).toEqual(all(false));
  });

  it('pend des guirlandes à une partie des balcons, sur leur garde-corps', () => {
    const list = all(true);
    const balconies = of(list, 'balcony');
    const onBalcony = of(list, 'lights').filter((l) => l.sx === 1);
    expect(onBalcony.length).toBeGreaterThan(balconies.length * 0.2);
    expect(onBalcony.length).toBeLessThan(balconies.length * 0.8);
    for (const l of onBalcony) {
      const home = balconies.find((p) => Math.abs(p.x - l.x) < 0.01);
      expect(home).toBeDefined();
      expect(l.y).toBeCloseTo(home!.y + 0.93, 2);
      expect(l.z).toBeCloseTo(home!.z + 0.82, 2);
    }
  });

  it('en tend aussi au-dessus de quelques portes, plus courtes', () => {
    const list = of(all(true), 'lights').filter((l) => l.sx < 1);
    expect(list.length).toBeGreaterThan(0);
    for (const l of list) expect(l.y).toBeCloseTo(2.55, 2);
  });

  it('plante un bonhomme dans quelques jardins, hors de l’allée de la porte', () => {
    const list = all(true);
    const men = of(list, 'snowman');
    expect(men.length).toBeGreaterThan(0);
    expect(men.length).toBeLessThan(of(list, 'lawn').length / 2);
    for (const m of men) {
      const lawn = of(list, 'lawn').find((l) => Math.abs(m.x - l.x) < l.sx / 2 && m.z > l.z && m.z < l.z + l.sz);
      expect(lawn).toBeDefined();
      // L'allée est au quart gauche du jardin : le bonhomme est à droite.
      expect(m.x).toBeGreaterThan(lawn!.x);
    }
  });
});
