import { describe, expect, it } from 'vitest';
import { menuLabel, menuSigns, MENU_SPOTS } from './garage-menu-model';
import { SPOTS } from './garage-spots';

const quiet = { online: 0, piece: false, level: 1, news: false };

describe('menu du garage', () => {
  it('au calme : le niveau sur « Moi », rien d’autre', () => {
    expect(menuSigns(quiet)).toEqual({ friends: { badge: '0', tone: 'online', says: 'en ligne, personne d’autre' }, challenges: {}, records: {}, outfit: {}, me: { badge: '1' }, settings: {} });
  });

  it('« Amis » dit si je suis en ligne et combien d’autres le sont, zéro compris', () => {
    expect(menuSigns({ ...quiet, online: 3 }).friends).toEqual({ badge: '3', tone: 'online', says: 'en ligne, 3 connectés' });
    expect(menuSigns({ ...quiet, online: 1 }).friends.says).toBe('en ligne, 1 connecté');
    expect(menuSigns(quiet).friends).toEqual({ badge: '0', tone: 'online', says: 'en ligne, personne d’autre' });
  });

  it('« Amis » hors ligne : un point gris, sans nombre', () => {
    expect(menuSigns({ ...quiet, online: undefined }).friends).toEqual({ dot: true, tone: 'offline', says: 'hors ligne' });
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

  it('« Amis » n’a pas d’objet : la porte, elle, mène aux sorties', () => {
    expect(Object.keys(MENU_SPOTS)).not.toContain('friends');
    expect(SPOTS.door.tag).toBe('Sorties');
  });

  it('« Records » mène à l’étage du Hall of fame, en haut de la vitrine', () => {
    expect(MENU_SPOTS.records).toBe('records');
    expect(SPOTS.records.label).toBe('La vitrine : le Hall of fame');
  });

  it('au repos, aucun objet ne porte d’étiquette', () => {
    expect(Object.values(SPOTS).filter((s) => 'always' in s)).toEqual([]);
  });
});
