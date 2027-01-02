import { describe, expect, it } from 'vitest';
import { FIGURE } from './figure.ts';
import { hairPoints } from './hair.ts';
import { hairCover } from './head.ts';
import { LEATHER, LEATHER_STRIPS } from './helmet-cage.ts';
import { AERO, CHRONO, CLIMB, PURSUIT, RETRO, SCREEN, helmetShell } from './helmet.ts';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { finishesOf } from '../../src/render/core/region-material.ts';
import { paintsOf } from '../../src/domain/progress/wardrobe/wardrobe.ts';

// Les cheveux des modèles sont tassés pour l'aéro : toute autre coque portée par-dessus doit les couvrir de même.
describe('les autres coques de casque', () => {
  const aero = helmetShell(AERO);
  const climb = helmetShell(CLIMB);

  for (const [name, face] of Object.entries(FIGURE)) {
    it(`le grimpeur couvre les cheveux tassés sous l’aéro (${name}), même au fond de ses fenêtres`, () => {
      const under = hairPoints(face.face, hairCover).filter((p) => aero.cover(...p) < 0);
      expect(under.length).toBeGreaterThan(500);
      expect(under.filter((p) => climb.solid(...p) >= 0)).toEqual([]);
    });
  }

  const chrono = helmetShell(CHRONO);
  for (const [name, face] of Object.entries(FIGURE)) {
    it(`le chrono couvre les cheveux tassés sous l’aéro (${name})`, () => {
      const under = hairPoints(face.face, hairCover).filter((p) => aero.cover(...p) < 0);
      expect(under.filter((p) => chrono.cover(...p) >= 0)).toEqual([]);
    });
  }

  const screen = helmetShell(SCREEN);
  for (const [name, face] of Object.entries(FIGURE)) {
    it(`le chrono à écran couvre les cheveux tassés sous l’aéro (${name})`, () => {
      const under = hairPoints(face.face, hairCover).filter((p) => aero.cover(...p) < 0);
      expect(under.filter((p) => screen.cover(...p) >= 0)).toEqual([]);
    });
  }

  for (const [name, face] of Object.entries(FIGURE)) {
    it(`le casque à boudins passe par-dessus les cheveux (${name}) : aucun ne traverse une bande`, () => {
      const hair = hairPoints(face.face, hairCover);
      const through = LEATHER_STRIPS.flatMap(({ path, wide, thick }) =>
        // Au-dessus du bandeau : dessous, il cache tout.
        path.filter((q) => LEATHER.rimCut(q[1], q[2]) < -0.028).filter((q) => {
          // Le sens « dehors » de la bande en ce point, depuis le milieu de la tête, d'équerre avec elle.
          const i = path.indexOf(q);
          const step = path[i + 1]!.map((v, k) => v - path[i - 1]![k]!);
          const along = step.map((v) => v / Math.hypot(...step));
          const out = [q[0], q[1] - 0.03, q[2] * 0.6];
          const lean = out.reduce((sum, v, k) => sum + v * along[k]!, 0);
          const square = out.map((v, k) => v - lean * along[k]!);
          const n = square.map((v) => v / Math.hypot(...square));
          return hair.some((p) => {
            const d = p.map((v, k) => v - q[k]!);
            const up = d[0]! * n[0]! + d[1]! * n[1]! + d[2]! * n[2]!;
            return Math.hypot(...d) ** 2 - up * up < (wide / 2) ** 2 && up > thick * 0.6 && up < 0.03;
          });
        }),
      );
      expect(through).toEqual([]);
    });
  }

  it('le casque à boudins est ouvert : on voit entre ses bandes, et ses piqûres sont posées dessus', () => {
    // En travers du sommet, à hauteur des oreilles : le cuir alterne avec le vide.
    const radial = (a: number) => Array.from({ length: 80 }, (_, i) => 0.06 + i * 0.001).some((r) => LEATHER.solid(r * Math.sin(a), 0.03 + r * Math.cos(a), 0.0) < 0);
    const seen = Array.from({ length: 121 }, (_, i) => radial(((i - 60) * Math.PI) / 180));
    const bands = seen.filter((on, i) => on && !seen[i - 1]).length;
    expect(bands).toBeGreaterThanOrEqual(5);
    expect(seen.filter((on) => !on).length).toBeGreaterThan(40);
    const { points, region } = LEATHER.stitches!;
    expect(region).toBe(REGION.thread);
    expect(points.length).toBeGreaterThan(1500);
    for (const p of points) expect(LEATHER.solid(...p)).toBeGreaterThan(-0.0015);
  });

  it('le casque à boudins n’a pas de trou sur le dessus : d’une bande à l’autre, jamais plus d’environ 3 cm', () => {
    for (const z of [-0.04, 0, 0.04]) {
      // En travers du sommet, degré par degré : le plus large intervalle sans cuir.
      let [hole, run] = [0, 0];
      for (let a = -40; a <= 40; a++) {
        const t = (a * Math.PI) / 180;
        const leather = Array.from({ length: 100 }, (_, i) => 0.06 + i * 0.001).some((r) => LEATHER.solid(r * Math.sin(t), 0.03 + r * Math.cos(t), z) < 0);
        run = leather ? 0 : run + 1;
        hole = Math.max(hole, run);
      }
      expect(hole, `z = ${z}`).toBeLessThanOrEqual(15);
    }
  });

  it('le cuir des boudins est noir ou marron : la couleur de casque ne le repeint pas, le fil reste clair', () => {
    const of = (kit: Parameters<typeof finishesOf>[0], region: keyof typeof REGION) => finishesOf(kit)[REGION[region]]!.color;
    expect(of({}, 'leather')).toBe(0x2c292a);
    expect(of({ helmet: { color: 0x2f9bff } }, 'leather')).toBe(0x2c292a);
    const brown = paintsOf({ helmetmodel: 'casque-boudins', leather: 'cuir-marron' });
    expect(brown.helmetModel).toBe('leather');
    expect(of(brown, 'leather')).toBe(0x7a431f);
    expect(of({ helmet: { color: 0x2f9bff } }, 'thread')).toBe(of({}, 'thread'));
  });

  it('le chrono à écran a une visière de 2 mm, droite de haut en bas, du front jusque sous le nez', () => {
    const { points } = screen.visor!;
    const half = points.length / 2;
    const gaps = points.slice(0, half).map((p, i) => Math.hypot(...p.map((v, k) => v - points[half + i]![k]!)));
    expect(Math.max(...gaps)).toBeLessThan(0.0021);
    // La colonne du milieu : une seule droite, sans bombé, de son bas sous le nez à son haut sur le front.
    const column = points.slice(0, half).filter((p) => Math.abs(p[0]) < 1e-6);
    const [a, b] = [column[0]!, column.at(-1)!];
    const [dy, dz] = [b[1] - a[1], b[2] - a[2]];
    for (const [, y, z] of column) expect(Math.abs((y - a[1]) * dz - (z - a[2]) * dy) / Math.hypot(dy, dz)).toBeLessThan(1e-4);
    expect(b[1]).toBeGreaterThan(0.045); // au-dessus des sourcils
    expect(a[1]).toBeLessThan(-0.04); // sous le bout du nez
    expect(a[1]).toBeGreaterThan(-0.062); // au-dessus de la bouche
    // Son bord arrière descend vers l'arrière et s'arrête devant l'oreille.
    const rearAt = (low: boolean) => Math.min(...points.filter((p) => (low ? p[1] < -0.05 : p[1] > 0.02)).map((p) => p[2]));
    expect(rearAt(true)).toBeLessThan(rearAt(false) - 0.02);
    expect(Math.min(...points.map((p) => p[2]))).toBeGreaterThan(0.005);
  });

  it('le chrono à écran a son cache-oreille et le fond de sa queue noirs', () => {
    for (const [x, y, z] of [[0.1, -0.04, -0.01], [-0.1, -0.04, -0.01], [0, -0.01, -0.165]] as const) expect(screen.region(x, y, z)).toBe(REGION.liner);
    expect(screen.region(0.1, 0.06, -0.03)).toBe(REGION.shell);
  });

  it('la visière du chrono est une feuille de 2 mm, comme un verre de lunettes, des yeux jusqu’aux oreilles', () => {
    const { points } = chrono.visor!;
    const half = points.length / 2; // la face de devant, puis la face de derrière, sommet pour sommet
    const gaps = points.slice(0, half).map((p, i) => Math.hypot(...p.map((v, k) => v - points[half + i]![k]!)));
    expect(Math.max(...gaps)).toBeLessThan(0.0021);
    expect(Math.min(...gaps)).toBeGreaterThan(0.0019);
    expect(Math.max(...points.map((p) => p[2]))).toBeGreaterThan(0.13);
    expect(Math.min(...points.map((p) => p[2]))).toBeGreaterThan(-0.12);
  });

  it('l’arrière de la visière prolonge le bord de la coque : rien ne dépasse sous sa ligne', () => {
    const rear = chrono.visor!.points.filter((p) => p[2] < -0.05);
    expect(rear.length).toBeGreaterThan(20);
    for (const [, y, z] of rear) expect(chrono.rimCut(y, z)).toBeLessThan(0.0015); // positif : sous le bord
    // Elle finit en pointe, au coin où l'arc de la coque rejoint ce bord.
    const tipZ = Math.min(...rear.map((p) => p[2]));
    const tip = rear.filter((p) => p[2] < tipZ + 0.001).map((p) => p[1]);
    expect(Math.max(...tip) - Math.min(...tip)).toBeLessThan(0.004);
  });

  it('la visière est droite de haut en bas : elle ne se courbe qu’autour de la tête', () => {
    const { points, normals } = chrono.visor!;
    // La colonne du milieu de la face de devant : ses points sont sur une même droite et regardent du même côté.
    const column = points.flatMap((p, i) => (Math.abs(p[0]) < 1e-6 && i < points.length / 2 ? [i] : []));
    expect(column.length).toBeGreaterThan(5);
    const [a, b] = [points[column[0]!]!, points[column.at(-1)!]!];
    const [dy, dz] = [b[1] - a[1], b[2] - a[2]];
    for (const i of column) {
      const [, y, z] = points[i]!;
      expect(Math.abs((y - a[1]) * dz - (z - a[2]) * dy) / Math.hypot(dy, dz)).toBeLessThan(0.0003);
      normals[i]!.forEach((v, k) => expect(v).toBeCloseTo(normals[column[0]!]![k]!, 1));
    }
  });

  it('derrière la visière, la coque est vide : rien d’épais devant le visage', () => {
    for (const [x, y, z] of [[0, -0.01, 0.13], [0, -0.01, 0.1], [0.085, -0.03, 0.02], [0.08, -0.02, 0.06]] as const) {
      expect(chrono.solid(x, y, z)).toBeGreaterThan(0);
    }
  });

  // Autour d'un axe transversal au milieu de la coque : 0° vers le haut, positif vers l'avant.
  const holed = (turn: number, x: number) => {
    const a = (turn * Math.PI) / 180;
    let r = 0.2; // on descend jusqu'à la face extérieure
    while (r > 0.05 && climb.cover(x, 0.042 + r * Math.cos(a), -0.018 + r * Math.sin(a)) > 0) r -= 0.001;
    return climb.vents(x, 0.042 + (r - 0.002) * Math.cos(a), -0.018 + (r - 0.002) * Math.sin(a)) < 0;
  };
  const across = Array.from({ length: 71 }, (_, i) => -0.07 + 0.002 * i);

  it('ses fentes courent du front à la nuque : aucune bande pleine entre elles et les bouts', () => {
    const openings = (turn: number) => across.filter((x, i) => holed(turn, x) && !(i > 0 && holed(turn, across[i - 1]!))).length;
    const bare = [-100, -60, -40, -20, 0, 20, 60, 70].filter((turn) => openings(turn) < 3);
    expect(bare).toEqual([]);
  });

  it('une barre pleine ferme le haut de la nuque, entre les fentes du dessus et les sorties du bas', () => {
    expect(across.filter((x) => Math.abs(x) <= 0.035 && holed(-80, x))).toEqual([]);
  });

  it('ses fenêtres s’ouvrent là où l’aéro est plein', () => {
    let open = 0;
    for (let x = -0.08; x <= 0.08; x += 0.004) for (let z = -0.1; z <= 0.1; z += 0.004) if (climb.vents(x, 0.13, z) < 0 && climb.region(x, 0.13, z) !== 0) open++;
    expect(open).toBeGreaterThan(200);
  });
});

describe('la coque des années 80-90', () => {
  const retro = helmetShell(RETRO);
  /** Le point de la coque (ouvertures non comptées) dans cette direction depuis son centre, enfoncé de `depth`. */
  const under = (dir: [number, number, number], depth: number): [number, number, number] => {
    const n = Math.hypot(...dir);
    const at = (t: number): [number, number, number] => [(dir[0] / n) * t, 0.062 + (dir[1] / n) * t, 0.006 + (dir[2] / n) * t];
    let lo = 0;
    let hi = 0.3;
    for (let i = 0; i < 30; i++) {
      const t = (lo + hi) / 2;
      if (retro.cover(...at(t)) < 0) lo = t;
      else hi = t;
    }
    return at(lo - depth);
  };

  it('ses trous ovales s’ouvrent sur le dessus et la nuque, avec de la coque entre eux', () => {
    const top = (degrees: number): [number, number, number] => [0, Math.cos((degrees * Math.PI) / 180) * 0.104, Math.sin((degrees * Math.PI) / 180) * 0.121];
    for (const degrees of [28, -9, -47]) expect(retro.solid(...under(top(degrees), 0.003))).toBeGreaterThan(0);
    for (const degrees of [10, -29]) expect(retro.solid(...under(top(degrees), 0.003))).toBeLessThan(0);
    expect(retro.solid(...under([0.032, 0.038, -0.107], 0.003))).toBeGreaterThan(0);
  });

  it('ses aplats : rose sur le flanc, jaune vers la nuque, le dessus à la couleur choisie', () => {
    const flankAt = (z: number, y: number) => under([0.1, y - 0.062, z - 0.006], 0);
    expect(retro.region(...flankAt(0.045, 0.048))).toBe(REGION.fluoPink);
    expect(retro.region(...flankAt(-0.09, 0.03))).toBe(REGION.fluoYellow);
    expect(retro.region(...under([0.03, 0.1, 0.03], 0))).toBe(REGION.shell);
  });

  for (const [name, face] of Object.entries(FIGURE)) {
    it(`les cheveux (${name}) ne la traversent pas`, () => {
      const through = hairPoints(face.face, hairCover).filter((p) => retro.rimCut(p[1], p[2]) < -0.006 && retro.cover(...p) > 0);
      expect(through).toEqual([]);
    });
  }
});

describe('le chrono de 1989', () => {
  const pursuit = helmetShell(PURSUIT);

  it('sa queue finit en pointe, à hauteur du front, et dépasse de loin la nuque', () => {
    const wide = (z: number) => Array.from({ length: 160 }, (_, i) => i * 0.001).filter((x) => Array.from({ length: 120 }, (_, j) => j * 0.0015).some((y) => pursuit.solid(x, y, z) < 0)).length * 0.001;
    expect(wide(-0.19)).toBeGreaterThan(0);
    expect(wide(-0.19)).toBeLessThan(0.025);
    expect(wide(0)).toBeGreaterThan(0.085);
    expect(wide(-0.215)).toBe(0);
  });

  it('il se porte enfoncé : son bord arrive sur le front, juste au-dessus des lunettes', () => {
    // `rimCut` est positif sous le bord (retiré), négatif au-dessus (gardé) ; avant, le bord était à 0,05.
    expect(pursuit.rimCut(0.042, 0.11)).toBeLessThan(0);
    expect(pursuit.rimCut(0.03, 0.11)).toBeGreaterThan(0);
  });

  it('il laisse les oreilles libres : son bord passe au-dessus d’elles', () => {
    for (let y = -0.02; y < 0.025; y += 0.004) expect(pursuit.solid(0.085, y, -0.005)).toBeGreaterThan(0);
  });

  for (const [name, face] of Object.entries(FIGURE)) {
    it(`les cheveux (${name}) ne le traversent pas`, () => {
      const through = hairPoints(face.face, hairCover).filter((p) => pursuit.rimCut(p[1], p[2]) < -0.006 && pursuit.cover(...p) > 0);
      expect(through).toEqual([]);
    });
  }
});
