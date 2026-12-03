import { describe, expect, it } from 'vitest';
import type { UpdateState } from './app-updater';
import { UpdateInvite } from './update-invite';

function setup() {
  const world = { state: 'none' as UpdateState, calm: true, open: false, busy: false, shown: 0 };
  const invite = new UpdateInvite({
    state: () => world.state,
    canInterrupt: () => world.calm,
    view: {
      get isOpen() {
        return world.open;
      },
      show: () => {
        world.open = true;
        world.shown++;
      },
      hide: () => (world.open = false),
      setBusy: (busy) => (world.busy = busy),
    },
  });
  return { world, invite };
}

describe('UpdateInvite', () => {
  it('s’ouvre dès qu’une version attend, une seule fois', () => {
    const { world, invite } = setup();
    invite.refresh();
    expect(world.open).toBe(false);
    world.state = 'ready';
    invite.refresh();
    invite.refresh();
    expect(world.shown).toBe(1);
  });

  it('attend le bon moment : sortie en cours, autre écran ou autre fenêtre', () => {
    const { world, invite } = setup();
    world.state = 'ready';
    world.calm = false;
    invite.refresh();
    expect(world.open).toBe(false);
    world.calm = true;
    invite.refresh();
    expect(world.open).toBe(true);
  });

  it('« Plus tard » : ne revient plus', () => {
    const { world, invite } = setup();
    world.state = 'ready';
    invite.refresh();
    invite.postpone();
    invite.refresh();
    expect(world.open).toBe(false);
    expect(world.shown).toBe(1);
  });

  it('quitter l’accueil la retire, y revenir la remontre', () => {
    const { world, invite } = setup();
    world.state = 'ready';
    invite.refresh();
    invite.leave();
    expect(world.open).toBe(false);
    invite.refresh();
    expect(world.shown).toBe(2);
  });

  it('pendant le changement de version : occupée, sans se rouvrir', () => {
    const { world, invite } = setup();
    world.state = 'applying';
    invite.refresh();
    expect(world.busy).toBe(true);
    expect(world.open).toBe(false);
  });
});
