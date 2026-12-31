import { describe, expect, it } from 'vitest';
import { WHATS_NEW } from './entries';
import { selectForCard } from './unseen';
import entry from './catalog/2026-12-30-voici-mamoulinette-com';

const announcement = { id: '2026-12-30-voici-mamoulinette-com', ...entry };
/** L'annonce « Bientôt sur mamoulinette.com », retirée : des cyclistes l'ont pour repère de lecture. */
const BEFORE = '2026-12-30-vers-mamoulinette-com';

describe('déménagement', () => {
  it('la carte le montre même à qui a vu l’annonce et les autres nouveautés du même jour', () => {
    const picked = selectForCard([announcement], BEFORE, Date.UTC(2026, 11, 31));
    expect(picked?.featured.id).toBe(announcement.id);
  });

  it('dit ce qu’il y a à faire et ce qui suit : sorties en attente, compte, icône', () => {
    for (const words of ['mamoulinette.com', 'sorties en attente', 'ton compte te suit', 'icône']) expect(entry.text).toContain(words);
  });

  it('dit où sont les sorties à envoyer : on la lit aussi depuis la nouvelle adresse', () => {
    expect(entry.text).toContain('sur l’ancienne adresse, envoie tes sorties en attente avant de mettre à jour');
  });

  it('l’annonce d’avant le déménagement n’est plus au journal', () => {
    expect(WHATS_NEW.map((e) => e.id)).not.toContain(BEFORE);
  });
});
