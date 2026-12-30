import { describe, expect, it, vi } from 'vitest';
import { tellRider } from './tell-rider';

function setup(isOpen: boolean, wallOpen: boolean) {
  const to = { panel: { isOpen, notice: vi.fn() }, wall: vi.fn(() => wallOpen), openPanel: vi.fn() };
  tellRider('Pas encore relié à la salle.', to);
  return to;
}

describe('où dire un refus', () => {
  it('dans le panneau quand il est devant, même par-dessus le mur', () => {
    const to = setup(true, true);
    expect(to.panel.notice).toHaveBeenCalledWith('Pas encore relié à la salle.');
    expect(to.wall).not.toHaveBeenCalled();
    expect(to.openPanel).not.toHaveBeenCalled();
  });

  it('sinon dans la barre du mur', () => {
    const to = setup(false, true);
    expect(to.wall).toHaveBeenCalledWith('Pas encore relié à la salle.');
    expect(to.panel.notice).not.toHaveBeenCalled();
    expect(to.openPanel).not.toHaveBeenCalled();
  });

  it('sans mur ni panneau : le panneau s’ouvre pour le dire', () => {
    const to = setup(false, false);
    expect(to.openPanel).toHaveBeenCalled();
    expect(to.panel.notice).toHaveBeenCalledWith('Pas encore relié à la salle.');
  });
});
