import { describe, expect, it } from 'vitest';
import { removeAll } from './remove-all';

describe('removeAll', () => {
  it('recommence tant que le retrait fait réapparaître le motif', () => {
    expect(removeAll('a<!<!-- x -->-- y -->b', /<!--[\s\S]*?-->/g)).toBe('ab');
  });

  it('laisse un texte sans le motif tel quel', () => {
    expect(removeAll('<b>gras</b>', /<!--[\s\S]*?-->/g)).toBe('<b>gras</b>');
  });
});
