import { describe, expect, it } from 'vitest';
import { riderSvg } from './climb-rider';

const at = { x: 0, y: 0, angle: 0, scale: 1 };
const LENS = 'M28 -108 L39 -109 L37 -104 L30 -104 Z';

describe('le cycliste de la montée', () => {
  it('porte ses lunettes par défaut', () => {
    expect(riderSvg({}, at)).toContain(LENS);
  });

  it('n’a pas de verre quand il roule sans lunettes', () => {
    expect(riderSvg({ glasses: 'none' }, at)).not.toContain(LENS);
  });

  it('garde un verre avec les autres modèles', () => {
    for (const glasses of ['shield', 'half', 'round'] as const) expect(riderSvg({ glasses }, at)).toContain(LENS);
  });
});
