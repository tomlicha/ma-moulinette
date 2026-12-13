import html from '../../index.html?raw';
import { describe, expect, it } from 'vitest';
import { MAX_MEMBERS } from '../server/groups';

describe('curseur « Coureurs virtuels »', () => {
  it('va jusqu’à remplir un groupe, moi compris', () => {
    expect(Number(/id="virtual" type="range" min="0" max="(\d+)"/.exec(html)?.[1])).toBe(MAX_MEMBERS - 1);
  });
});
