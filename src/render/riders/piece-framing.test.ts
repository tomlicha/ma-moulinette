import { describe, expect, it } from 'vitest';
import { SLOTS } from '../../domain/progress/wardrobe/pieces';
import { REGION } from '../core/asset-contract';
import { framingOf, pieceKit, shotPose } from './piece-framing';

describe('framingOf : la photo d’une pièce seule', () => {
  it('chaque emplacement montre des zones du modèle qui existent, vues d’une direction', () => {
    for (const slot of SLOTS) {
      const f = framingOf(slot, 'bike');
      expect(f.regions.length).toBeGreaterThan(0);
      for (const r of f.regions) expect(REGION[r]).toBeTypeOf('number');
      expect(Math.hypot(...f.view)).toBeGreaterThan(0);
    }
  });

  it('le maillot seul : ses trois zones, sur le personnage debout, même à vélo', () => {
    expect(framingOf('jersey', 'bike')).toMatchObject({ regions: ['jersey', 'jerseyAlt', 'jerseyAccent'], figure: 'run', logo: true });
    expect(framingOf('shorts', 'bike').logo).toBe(false);
  });

  it('une pièce seule, pas la paire : une chaussure, un gant, une chaussette, la roue avant', () => {
    expect(framingOf('shoe', 'bike').bones).toEqual(['foot_r']);
    expect(framingOf('glove', 'run')).toMatchObject({ figure: 'bike', bones: ['hand_r'] });
    expect(framingOf('sock', 'run').bones).toEqual(['shin_r', 'foot_r']);
    // Le modèle n'a pas de chaussette sous la chaussure : on la montre chaussée, sinon le pied manque.
    expect(framingOf('sock', 'bike').figure).toBe('bike'); // avec la chaussure de vélo qu'il porte
    expect(framingOf('sock', 'run').regions).toEqual(expect.arrayContaining(['sock', 'runUpper', 'shoe']));
    expect(framingOf('tyre', 'bike').under).toBe('wheel_front');
  });

  it('le maillot sans ce qui reprend ses couleurs ailleurs (chaussures, chaussettes) : le haut du corps seulement', () => {
    const bones = framingOf('jersey', 'bike').bones!;
    expect(bones).toContain('chest');
    expect(bones).toContain('upperarm_l');
    expect(bones.some((b) => /thigh|shin|foot/.test(b))).toBe(false);
  });

  it('casque et chaussures : ceux du sport ; les pièces du vélo : sur le vélo', () => {
    expect(framingOf('helmet', 'bike').figure).toBe('bike');
    expect(framingOf('helmet', 'run').figure).toBe('run');
    expect(framingOf('shoe', 'run').figure).toBe('run');
    expect(framingOf('frame', 'run').figure).toBe('bike');
  });
});

describe('pieceKit : ce qui change la photo d’une pièce', () => {
  it('garde les couleurs de ses zones, oublie le reste de la tenue', () => {
    const kit = { jersey: { color: 1 }, jerseyAlt: { color: 2 }, shorts: { color: 3 }, frame: { color: 4 }, logo: 'crest' as const };
    expect(pieceKit(kit, framingOf('jersey', 'bike'))).toEqual({ jersey: { color: 1 }, jerseyAlt: { color: 2 }, logo: 'crest' });
    expect(pieceKit(kit, framingOf('shorts', 'bike'))).toEqual({ shorts: { color: 3 } });
  });

  it('les verres d’une autre paire suivent ceux du grand écran ; le modèle porté compte', () => {
    expect(pieceKit({ lens: { color: 5 }, glasses: 'round', helmet: { color: 6 } }, framingOf('lens', 'bike'))).toEqual({ lens: { color: 5 }, glasses: 'round' });
  });

  it('la tige de la chaussure de running prend le maillot quand aucune chaussure n’est choisie', () => {
    expect(pieceKit({ jersey: { color: 7 } }, framingOf('shoe', 'run'))).toEqual({ jersey: { color: 7 } });
  });
});

describe('shotPose : la caméra qui cadre une pièce', () => {
  it('se place dans la direction demandée, assez loin pour que la pièce tienne dans l’image', () => {
    const p = shotPose([1, 2, 3], 0.5, [0, 0, 2], 30);
    expect(p[0]).toBeCloseTo(1);
    expect(p[1]).toBeCloseTo(2);
    const d = p[2] - 3;
    expect(0.5 / d).toBeLessThanOrEqual(Math.sin((15 * Math.PI) / 180));
    expect(d).toBeLessThan(2.5);
  });
});
