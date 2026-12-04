import { describe, expect, it } from 'vitest';
import { climbOf } from '../../domain/progress/climb';
import { shade } from './climb-color';
import { climbLayout } from './climb-layout';
import { climbScene, PALETTE } from './climb-scene';

const climb = climbOf({ level: 12, into: 160, span: 430 });
const layout = climbLayout({ width: 1280, height: 800 }, climb);

describe('le paysage de la montée', () => {
  const scene = climbScene(layout, 'cols', { jersey: { color: 0xff6b5a } });

  it('pose une borne par niveau, du niveau atteint au sommet', () => {
    expect([...scene.matchAll(/data-marker="(\w+)"/g)].map((m) => m[1])).toEqual(['done', 'between', 'next', 'summit']);
  });

  it('habille le coureur de la tenue portée, et laisse le reste d’origine', () => {
    expect(scene).toContain('#ff6b5a');
    expect(scene).toContain('#16181d');
  });

  it('change de ciel avec l’étape, et retombe toujours sur le même dessin', () => {
    expect(climbScene(layout, 'clouds', {})).toContain(PALETTE.clouds.sky[0]);
    expect(climbScene(layout, 'cols', { jersey: { color: 0xff6b5a } })).toBe(scene);
  });

  it('ne laisse aucun nombre illisible dans le dessin', () => {
    for (const stage of ['plain', 'cols', 'clouds'] as const) expect(climbScene(layout, stage, {})).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('éclaircit et assombrit une couleur', () => {
    expect(shade('#808080', 1)).toBe('#ffffff');
    expect(shade('#808080', -1)).toBe('#000000');
  });
});
