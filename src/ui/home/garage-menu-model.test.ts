import { describe, expect, it } from 'vitest';
import { menuLabel, menuSigns, MENU_SPOTS } from './garage-menu-model';
import { SPOTS } from './garage-spots';

const quiet = { riding: 0, rendezvous: false, piece: false, level: 1, news: false };

describe('menu du garage', () => {
  it('au calme : le niveau sur « Moi », rien d’autre', () => {
    expect(menuSigns(quiet)).toEqual({ friends: {}, challenges: {}, records: {}, outfit: {}, me: { badge: '1' }, settings: {} });
  });

  it('le nombre d’amis en sortie l’emporte sur le point du rendez-vous', () => {
    expect(menuSigns({ ...quiet, riding: 2, rendezvous: true }).friends).toEqual({ badge: '2', says: '2 en sortie, un rendez-vous aujourd’hui' });
    expect(menuSigns({ ...quiet, rendezvous: true }).friends).toEqual({ dot: true, says: 'un rendez-vous aujourd’hui' });
  });

  it('une pièce à choisir et des nouveautés non lues : un point', () => {
    const s = menuSigns({ ...quiet, piece: true, news: true });
    expect(s.outfit).toEqual({ dot: true, says: 'une pièce à choisir' });
    expect(s.settings).toEqual({ dot: true, says: 'des nouveautés' });
  });

  it('niveau inconnu (carnet pas encore lu) : pas de numéro', () => {
    expect(menuSigns({ ...quiet, level: undefined }).me).toEqual({});
  });

  it('le nom lu dit aussi le signe', () => {
    expect(menuLabel('friends', { badge: '2', says: '2 en sortie' })).toBe('Amis : 2 en sortie');
    expect(menuLabel('challenges', {})).toBe('Défis');
    expect(menuLabel('me', { badge: '4' })).toBe('Moi : niveau 4');
  });

  it('l’entrée et l’étiquette de son objet disent le même mot', () => {
    for (const [entry, spot] of Object.entries(MENU_SPOTS)) expect(SPOTS[spot].tag).toBe(menuLabel(entry as keyof typeof MENU_SPOTS, {}));
    expect(SPOTS.computer.tag).toBe('Comptes reliés');
  });

  it('« Records » mène à l’étage du Hall of fame, en haut de la vitrine', () => {
    expect(MENU_SPOTS.records).toBe('records');
    expect(SPOTS.records.label).toBe('La vitrine : le Hall of fame');
  });

  it('au repos, aucun objet ne porte d’étiquette', () => {
    expect(Object.values(SPOTS).filter((s) => 'always' in s)).toEqual([]);
  });
});
