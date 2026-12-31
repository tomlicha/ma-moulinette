import { describe, expect, it } from 'vitest';
import { keysIn } from './keys.ts';

const IMPORT = "import { tr, trn } from '../shared/i18n/tr';\n";

describe('keysIn', () => {
  it('lit le texte des appels à tr et les deux formes de trn', () => {
    const got = keysIn(`${IMPORT}tr('Brancher'); tr(\`Rouler\`, {}); trn(n, '{n} sortie', '{n} sorties');`, 'a.ts');
    expect(got.keys).toEqual(['Brancher', 'Rouler', '{n} sortie', '{n} sorties']);
    expect(got.unreadable).toEqual([]);
  });

  it('refuse un texte qui n’est pas écrit en toutes lettres : il échapperait à la traduction', () => {
    const got = keysIn(`${IMPORT}tr(label); tr(\`Vitesse \${n}\`); trn(n, one, '{n} sorties');`, 'a.ts');
    expect(got.unreadable).toEqual(['a.ts:2 tr(label)', 'a.ts:2 tr(`Vitesse ${n}`)', 'a.ts:2 trn(n, one, \'{n} sorties\')']);
  });

  it('ignore une autre fonction du même nom', () => {
    expect(keysIn("const tr = (x: number) => x; tr(1);", 'a.ts')).toEqual({ keys: [], unreadable: [] });
  });
});
