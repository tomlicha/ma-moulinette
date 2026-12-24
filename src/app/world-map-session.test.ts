import { describe, expect, it, vi } from 'vitest';
import { WorldMapSession } from './world-map-session';

function setup(canOpen = true) {
  const screen = { open: vi.fn(), highlight: vi.fn(), close: vi.fn() };
  const deps = {
    ids: vi.fn(() => ['col', 'rive', 'montreal']),
    selected: vi.fn(() => 'col'),
    canOpen: vi.fn(() => canOpen),
    choose: vi.fn(),
    detail: vi.fn(),
    covered: vi.fn(),
    closeDetail: vi.fn(),
  };
  return { session: new WorldMapSession(screen, deps), screen, deps };
}

describe('WorldMapSession', () => {
  it('ouvre sur le parcours retenu et couvre la scène', () => {
    const { session, screen, deps } = setup();
    session.open(null);
    expect(screen.open).toHaveBeenCalledWith('col', null);
    expect(deps.covered).toHaveBeenCalledWith(true);
  });

  it('les parcours de la carte sont relus à chaque ouverture : le sport a pu changer', () => {
    const { session, screen, deps } = setup();
    deps.ids.mockReturnValue(['col', 'stade']);
    deps.selected.mockReturnValue('stade');
    session.open(null);
    expect(screen.open).toHaveBeenCalledWith('stade', null);
  });

  it('pendant un départ, ne s’ouvre pas', () => {
    const { session, screen, deps } = setup(false);
    session.open(null);
    expect(screen.open).not.toHaveBeenCalled();
    expect(deps.covered).not.toHaveBeenCalled();
  });

  it('mettre en avant puis choisir retient une seule fois et ferme', () => {
    const { session, screen, deps } = setup();
    session.open(null);
    session.highlight('rive');
    expect(screen.highlight).toHaveBeenCalledWith('rive');
    expect(deps.choose).not.toHaveBeenCalled();
    session.choose();
    session.choose();
    expect(deps.choose.mock.calls).toEqual([['rive']]);
    expect(screen.close).toHaveBeenCalledTimes(1);
    expect(deps.covered).toHaveBeenLastCalledWith(false);
  });

  it('un parcours inconnu est ignoré', () => {
    const { session, screen, deps } = setup();
    session.open(null);
    session.highlight('inconnu');
    session.choose();
    expect(screen.highlight).not.toHaveBeenCalled();
    expect(deps.choose).toHaveBeenCalledWith('col');
  });

  it('un choix retenu inconnu (ancienne version) ouvre sur le premier parcours', () => {
    const { session, screen, deps } = setup();
    deps.selected.mockReturnValue('disparu');
    session.open(null);
    expect(screen.open).toHaveBeenCalledWith('col', null);
  });

  it('fermer ne choisit rien, une seule fois', () => {
    const { session, screen, deps } = setup();
    session.open(null);
    session.highlight('rive');
    session.dismiss();
    session.dismiss();
    expect(deps.choose).not.toHaveBeenCalled();
    expect(screen.close).toHaveBeenCalledTimes(1);
    expect(deps.covered.mock.calls).toEqual([[true], [false]]);
  });

  it('fermer emporte le plan détaillé, seulement si la carte était ouverte (celui de l’ancien menu reste)', () => {
    const { session, deps } = setup();
    session.dismiss();
    expect(deps.closeDetail).not.toHaveBeenCalled();
    session.open(null);
    session.dismiss();
    expect(deps.closeDetail).toHaveBeenCalledTimes(1);
  });

  it('le détail porte sur le parcours mis en avant, sans fermer', () => {
    const { session, screen, deps } = setup();
    session.open(null);
    session.highlight('montreal');
    session.detail();
    expect(deps.detail).toHaveBeenCalledWith('montreal');
    expect(screen.close).not.toHaveBeenCalled();
  });
});
