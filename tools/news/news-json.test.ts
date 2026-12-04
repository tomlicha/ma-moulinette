import { describe, expect, it } from 'vitest';
import { readCatalog } from './news-json';

describe('readCatalog', () => {
  it('rend chaque entrée du catalogue avec son id, triées', async () => {
    const entries = await readCatalog();
    const ids = entries.map((e) => e.id as string);
    expect(ids).toContain('2026-12-02-invitation-mise-a-jour');
    expect(ids).toEqual([...ids].sort());
    expect(entries.every((e) => typeof e.title === 'string' && typeof e.text === 'string')).toBe(true);
  });
});
