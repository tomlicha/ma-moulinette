import { describe, expect, it } from 'vitest';
import { MirrorStage, type MirrorRider } from './mirror-stage';

const kit = {};
/** Laisse les promesses du coureur se résoudre. */
const settled = () => new Promise((done) => setTimeout(done));

function setup() {
  const log: string[] = [];
  const drawn: boolean[] = [];
  const state = { broken: false };
  const rider = (sport: string): MirrorRider => ({
    reveal: (on) => log.push(`${on ? 'montre' : 'cache'} ${sport}`),
    paint: () => log.push(`paint ${sport}`),
    turn: (d) => log.push(`turn ${sport} ${d}`),
    setFigure: async (f) => void log.push(`figure ${sport} ${f}`),
    dispose: () => log.push(`dispose ${sport}`),
  });
  const mirror = new MirrorStage({
    open: async (_kit, sport) => {
      if (state.broken) throw new Error('pas de 3D');
      log.push(`open ${sport}`);
      return rider(sport);
    },
    drawn: (ok) => drawn.push(ok),
  });
  const opens = () => log.filter((l) => l.startsWith('open '));
  return { mirror, log, drawn, state, opens };
}

describe('MirrorStage', () => {
  it('crée le coureur une fois, puis le repeint', async () => {
    const { mirror, log, opens } = setup();
    mirror.show(kit, 'bike', 'm');
    mirror.show(kit, 'bike', 'f');
    await settled();
    expect(opens()).toEqual(['open bike']);
    expect(log.slice(-4)).toEqual(['montre bike', 'paint bike', 'turn bike 0', 'figure bike f']);
  });

  it('garde le coureur d’une ouverture à l’autre, de face', async () => {
    const { mirror, log, opens } = setup();
    mirror.show(kit, 'bike', 'm');
    mirror.turn(90);
    mirror.close();
    await settled();
    log.length = 0;
    mirror.show(kit, 'bike', 'm');
    await settled();
    expect(opens()).toEqual([]);
    expect(log).toContain('turn bike 0');
    expect(log).not.toContain('dispose bike');
  });

  it('a un coureur par sport, et ne montre que celui du sport choisi', async () => {
    const { mirror, log, opens } = setup();
    mirror.show(kit, 'bike', 'm');
    mirror.show(kit, 'run', 'm');
    await settled();
    log.length = 0;
    mirror.show(kit, 'bike', 'm');
    await settled();
    expect(opens()).toEqual([]);
    expect(log.slice(0, 2)).toEqual(['cache run', 'montre bike']);
  });

  it('rend tous les coureurs quand on quitte la page', async () => {
    const { mirror, log, opens } = setup();
    mirror.show(kit, 'bike', 'm');
    mirror.show(kit, 'run', 'm');
    mirror.release();
    await settled();
    expect(log).toEqual(expect.arrayContaining(['dispose bike', 'dispose run']));
    log.length = 0;
    mirror.show(kit, 'bike', 'm');
    await settled();
    expect(opens()).toEqual(['open bike']);
  });

  it('dit que le coureur ne peut pas être dessiné, et réessaie à la fois suivante', async () => {
    const { mirror, drawn, state, opens } = setup();
    state.broken = true;
    mirror.show(kit, 'bike', 'm');
    await settled();
    expect(drawn).toEqual([true, false]);
    state.broken = false;
    mirror.show(kit, 'bike', 'm');
    await settled();
    expect(opens()).toEqual(['open bike']);
    expect(drawn.at(-1)).toBe(true);
  });
});
