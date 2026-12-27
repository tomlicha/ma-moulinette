import { describe, expect, it } from 'vitest';
import { pieceById, SLOTS } from '../../domain/progress/wardrobe/pieces';
import { tileArt } from './piece-tile-art';

const piece = (id: string) => pieceById(id)!;

describe('tileArt', () => {
  it('le maillot vert et blanc montre toutes ses couleurs et son écusson', () => {
    const art = tileArt('jersey', piece('tenue-vert-blanc'));
    expect(art).toContain('#0a8a3c');
    expect(art).toContain('#ffffff');
    expect(art).toContain('data-logo');
  });

  it('l’origine du maillot : turquoise, manches sombres, bande blanche, sans écusson', () => {
    const art = tileArt('jersey', undefined);
    expect(art).toContain('#5be3c9');
    expect(art).toContain('#14202e');
    expect(art).toContain('#f4f4f0');
    expect(art).not.toContain('data-logo');
  });

  it('un maillot d’une seule couleur garde les manches et la bande d’origine', () => {
    const art = tileArt('jersey', piece('jersey-corail'));
    expect(art).toContain('#14202e');
    expect(art).not.toContain('#5be3c9');
  });

  it('un métal brille, une couleur mate non', () => {
    expect(tileArt('frame', piece('frame-chrome'))).toContain('linearGradient');
    expect(tileArt('frame', piece('frame-noir-mat'))).not.toContain('linearGradient');
  });

  it('deux dessins dans la même page n’ont jamais le même identifiant de reflet', () => {
    const ids = [tileArt('frame', piece('frame-chrome')), tileArt('helmet', piece('casque-chrome'))].map((a) => /id="([^"]+)"/.exec(a)?.[1]);
    expect(ids[0]).toBeTruthy();
    expect(ids[0]).not.toBe(ids[1]);
  });

  it('les lunettes prennent la couleur des verres portés', () => {
    expect(tileArt('glasses', piece('lunettes-rondes'), { lens: { color: 0x4fa8ff } })).toContain('#4fa8ff');
  });

  it('le cadre bicolore montre ses deux couleurs ; les pneus, leur gomme', () => {
    const mars = tileArt('frame', piece('cadre-mars'));
    expect(mars).toContain('#b8402a');
    expect(mars).toContain('#5a1e14');
    expect(tileArt('tyre', undefined)).toContain('#141518');
  });

  it('chaque emplacement a son dessin, à l’origine comme avec une pièce', () => {
    for (const slot of SLOTS) expect(tileArt(slot, undefined)).toMatch(/^<svg [^>]*viewBox="0 0 48 48"/);
  });
});

describe('le casque chrono', () => {
  it('a son dessin : une goutte et une visière à la teinte des verres portés, sur la case du modèle comme de la couleur', () => {
    const model = tileArt('helmetmodel', piece('casque-chrono'), { lens: { color: 0x123456 } });
    expect(model).not.toBe(tileArt('helmetmodel', piece('casque-grimpeur')));
    expect(model).toContain('#123456');
    expect(tileArt('helmet', undefined, { helmetModel: 'chrono', lens: { color: 0x123456 } } as never)).toContain('#123456');
  });
});
