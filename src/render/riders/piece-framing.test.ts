import { describe, expect, it } from 'vitest';
import { SLOTS } from '../../domain/progress/wardrobe/pieces';
import { REGION } from '../core/asset-contract';
import { framingOf, pieceKit, shotPose, sphereOf } from './piece-framing';

describe('framingOf : la photo d’une pièce seule', () => {
  it('chaque emplacement montre des zones du modèle qui existent, vues d’une direction', () => {
    for (const slot of SLOTS) {
      const f = framingOf(slot, 'bike');
      expect(f.regions.length).toBeGreaterThan(0);
      for (const r of f.regions) expect(REGION[r]).toBeTypeOf('number');
      expect(Math.hypot(...f.view)).toBeGreaterThan(0);
    }
  });

  it('le casque de 1989 se photographie de profil, pour sa queue pointue ; les autres de trois quarts', () => {
    expect(framingOf('helmetmodel', 'bike', 'tt89').view).toEqual([1, 0.3, 0.2]);
    expect(framingOf('helmetmodel', 'bike', 'chrono').view).toEqual(framingOf('helmetmodel', 'bike').view);
    expect(framingOf('glasses', 'bike', 'tt89').view).toEqual(framingOf('glasses', 'bike').view);
  });

  it('à pied, la casquette ne ramasse pas la doublure des chaussures : elle serait toute petite dans sa case', () => {
    for (const slot of ['helmet', 'helmetmodel'] as const) {
      expect(framingOf(slot, 'run').regions).not.toContain('liner');
      expect(framingOf(slot, 'bike').regions).toContain('liner');
    }
  });

  it('le maillot seul : ses trois zones, sur le personnage debout, même à vélo', () => {
    expect(framingOf('jersey', 'bike')).toMatchObject({ regions: ['jersey', 'jerseyAlt', 'jerseyAccent'], figure: 'run', logo: true });
    expect(framingOf('shorts', 'bike').logo).toBe(false);
  });

  it('une pièce seule, pas la paire : une chaussure, un gant, une chaussette, la roue avant', () => {
    expect(framingOf('shoe', 'bike').bones).toEqual(['foot_r']);
    expect(framingOf('glove', 'run')).toMatchObject({ figure: 'bike', bones: ['hand_r'] });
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

describe('la chaussette : une forme générique, sans chaussure', () => {
  it('le modèle n’a pas de chaussette sous la chaussure : la photo est celle d’une chaussette générique, à sa couleur', () => {
    const f = framingOf('sock', 'bike');
    expect(f.stand).toBe('sock');
    expect(pieceKit({ sock: { color: 9 }, shoe: { color: 3 }, jersey: { color: 7 } }, f)).toEqual({ sock: { color: 9 } });
  });
});

describe('la guidoline : sur tout le guidon', () => {
  it('la guidoline, le cintre, la potence et les cocottes, gardés dans la boîte du poste de pilotage', () => {
    const f = framingOf('tape', 'bike');
    expect([...f.regions].sort()).toEqual(['carbon', 'chrome', 'gum', 'rubber', 'tape']); // gum et chrome : cocottes et leviers de La Classique
    expect(f.within!.min[1]).toBeGreaterThan(0.68); // au-dessus de la roue avant
    expect(f.within!.min[2]).toBeGreaterThan(0.38); // devant le tube de direction
  });
});

describe('le pneu : avec sa roue', () => {
  it('la roue avant entière : pneu, jante, rayons, moyeu', () => {
    const f = framingOf('tyre', 'bike');
    expect(f.under).toBe('wheel_front');
    expect(f.regions).toEqual(expect.arrayContaining(['rubber', 'carbon', 'alloy', 'steel', 'decal']));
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

describe('sphereOf : la sphère des sommets gardés', () => {
  it('centrée sur la boîte des points, assez grande pour tous', () => {
    const s = sphereOf([0, 0, 0, 2, 0, 0, 1, 1, 0]);
    expect(s.center).toEqual([1, 0.5, 0]);
    expect(s.radius).toBeCloseTo(Math.hypot(1, 0.5));
  });

  it('aucun sommet gardé : une erreur, pour que la case garde le dessin au lieu d’une photo vide', () => {
    expect(() => sphereOf([])).toThrow();
  });
});

describe('le vélo et ses options', () => {
  it('chaque roue et chaque bidon se photographient seuls, d’après leur nœud du modèle', () => {
    expect(framingOf('frontwheel', 'bike').under).toBe('wheel_front');
    expect(framingOf('wheel', 'bike').under).toBe('wheel_rear');
    expect(framingOf('frontbottle', 'bike').under).toBe('front_bottle');
    expect(framingOf('rearbottle', 'run')).toMatchObject({ figure: 'bike', under: 'rear_bottle' });
  });

  it('le modèle de vélo et ses options changent la photo d’une pièce du vélo, pas celle d’un maillot', () => {
    const kit = { bike: 'tri' as const, batons: true, disc: true, frontBottle: true, rearBottle: true };
    expect(pieceKit(kit, framingOf('wheel', 'bike'))).toEqual(kit);
    expect(pieceKit(kit, framingOf('jersey', 'bike'))).toEqual({});
  });
});


describe('photo du maillot à pois', () => {
  it('garde les pois, sans quoi la case le montre tout blanc', () => {
    expect(pieceKit({ jersey: { color: 0xffffff }, dots: 0xff0019 }, framingOf('jersey', 'bike')).dots).toBe(0xff0019);
  });
});
