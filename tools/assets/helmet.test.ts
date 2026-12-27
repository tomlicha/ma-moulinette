import { describe, expect, it } from 'vitest';
import { FIGURE } from './figure.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { hairCover, hairPoints, headFrame } from './head.ts';
import { helmetMesh } from './helmet-glb.ts';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { AERO, CLIMB, FAIRING, helmetShell } from './helmet.ts';

// Les cheveux des modèles sont tassés pour l'aéro : toute autre coque portée par-dessus doit les couvrir de même.
describe('les autres coques de casque', () => {
  const aero = helmetShell(AERO);
  const climb = helmetShell(CLIMB);
  const fairing = helmetShell(FAIRING);

  for (const [name, face] of Object.entries(FIGURE)) {
    for (const [model, shell] of [['grimpeur', climb], ['caréné', fairing]] as const) {
      it(`le ${model} couvre les cheveux tassés sous l’aéro (${name}), même au fond de ses fenêtres`, () => {
        const under = hairPoints(face.face, hairCover).filter((p) => aero.cover(...p) < 0);
        expect(under.length).toBeGreaterThan(500);
        expect(under.filter((p) => shell.solid(...p) >= 0)).toEqual([]);
      });
    }
  }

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

describe('le casque caréné', () => {
  const shell = helmetShell(FAIRING);
  /** La face extérieure au-dessus de (x, z), en descendant. */
  const roof = (x: number, z: number) => {
    let y = 0.2;
    while (y > 0 && shell.cover(x, y, z) > 0) y -= 0.001;
    return y - 0.001;
  };

  it('a le dessus plein : ses ouvertures sont devant, sur les flancs et derrière', () => {
    let open = 0;
    for (let x = -0.03; x <= 0.03; x += 0.003) for (let z = -0.08; z <= 0.05; z += 0.004) if (shell.vents(x, roof(x, z), z) < 0) open++;
    expect(open).toBe(0);
  });

  it('porte une bande de la seconde couleur sur le dessus, les flancs restant de la première', () => {
    for (const z of [-0.08, -0.03, 0.02, 0.06]) {
      expect(shell.region(0, roof(0, z), z)).toBe(REGION.shellAlt);
      expect(shell.region(0.065, roof(0.065, z), z)).toBe(REGION.shell);
    }
  });

  it('sépare sa sortie arrière par une ailette', () => {
    const tail = (y: number) => -0.128 + 0.3 * (y - 0.03);
    const through = (x: number, y: number) => shell.vents(x, y, tail(y) + 0.004) < 0;
    expect(through(0, 0.05)).toBe(false);
    expect(through(0.018, 0.05)).toBe(true);
    expect(through(-0.018, 0.05)).toBe(true);
  });

  it('a un pan arrière à peine bombé : ni creux à l’œil, ni dôme', () => {
    const back = (x: number, y: number) => {
      let z = -0.2;
      while (z < 0 && shell.cover(x, y, z) > 0) z += 0.00025;
      return z;
    };
    for (const y of [0.03, 0.06]) {
      expect(back(0.055, y) - back(0, y)).toBeGreaterThan(0.0012);
      expect(back(0.055, y) - back(0, y)).toBeLessThan(0.004);
    }
  });

  it('garde son pan arrière clair : l’ombre des ouvertures n’y bave pas', async () => {
    const mesh = await helmetMesh(FAIRING);
    const F = headFrame(solveBindPose());
    const shade: number[] = [];
    for (let i = 0; i < mesh.ao.length; i++) {
      const p = F.origin.clone().fromArray(mesh.positions, i * 3).sub(F.origin);
      const painted = mesh.regions[i] === REGION.shell || mesh.regions[i] === REGION.shellAlt;
      if (painted && p.dot(F.face) < -0.095 && p.dot(F.axis) > 0.02) shade.push(mesh.ao[i]!);
    }
    expect(shade.length).toBeGreaterThan(200);
    expect(Math.min(...shade)).toBeGreaterThan(0.9);
  }, 60_000);
});
