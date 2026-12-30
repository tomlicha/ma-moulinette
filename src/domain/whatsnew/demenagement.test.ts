import { describe, expect, it } from 'vitest';
import entry from './catalog/2026-12-30-vers-mamoulinette-com';
import { selectForCard } from './unseen';

const announcement = { id: '2026-12-30-vers-mamoulinette-com', ...entry };

describe('annonce du déménagement', () => {
  it('la carte la montre même à qui a déjà vu les autres nouveautés du même jour', () => {
    const picked = selectForCard([announcement], '2026-12-30-segments-maillots', Date.UTC(2026, 11, 31));
    expect(picked?.featured.id).toBe(announcement.id);
  });

  it('n’invite pas à se connecter à la nouvelle adresse avant le déménagement', () => {
    expect(entry.text).toContain('après le déménagement');
    expect(entry.text).not.toContain('à la nouvelle adresse');
  });
});
