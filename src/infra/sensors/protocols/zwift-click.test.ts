import { describe, expect, it } from 'vitest';
import { decodeClickFrame } from './zwift-click';

const frame = (...n: number[]) => decodeClickFrame(Uint8Array.from(n));

describe('trames du Zwift Click', () => {
  it('premier modèle : 0 veut dire appuyé', () => {
    expect(frame(0x37, 0x08, 0x00, 0x10, 0x01)).toEqual({ kind: 'buttons', up: true, down: false });
    expect(frame(0x37, 0x08, 0x01, 0x10, 0x00)).toEqual({ kind: 'buttons', up: false, down: true });
    expect(frame(0x37, 0x08, 0x01, 0x10, 0x01)).toEqual({ kind: 'buttons', up: false, down: false });
  });

  it('v2 : un bit à zéro est un bouton appuyé', () => {
    expect(frame(0x23, 0x08, 0xff, 0xff, 0xff, 0xff, 0x0f)).toEqual({ kind: 'buttons', up: false, down: false });
    // 0xFFFFEFFF : gâchette « + » de droite
    expect(frame(0x23, 0x08, 0xff, 0xdf, 0xff, 0xff, 0x0f)).toEqual({ kind: 'buttons', up: true, down: false });
    // 0xFFFFFEFF : gâchette « − » de gauche
    expect(frame(0x23, 0x08, 0xff, 0xfd, 0xff, 0xff, 0x0f)).toEqual({ kind: 'buttons', up: false, down: true });
  });

  it('v2 : un champ d’une autre forme après le masque ne gêne pas', () => {
    expect(frame(0x23, 0x08, 0xff, 0xdf, 0xff, 0xff, 0x0f, 0x12, 0x02, 0x08, 0x00)).toEqual({ kind: 'buttons', up: true, down: false });
  });

  it('lit la pile', () => {
    expect(frame(0x19, 0x10, 0x50)).toEqual({ kind: 'battery', percent: 80 });
  });

  it('ignore le reste', () => {
    expect(frame(0x15)).toBeUndefined();
    expect(frame(0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e)).toBeUndefined();
    expect(frame(0x23)).toBeUndefined();
    expect(frame()).toBeUndefined();
  });
});
