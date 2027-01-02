import { describe, expect, it } from 'vitest';
import { MirrorStage, type MirrorRider } from './mirror-stage';

const kit = {};
/** Laisse les promesses du coureur se résoudre. */
const settled = () => new Promise((done) => setTimeout(done));

function setup(broken = false) {
  const log: string[] = [];
  const drawn: boolean[] = [];
  const rider = (sport: string): MirrorRider => ({
    paint: () => log.push(`paint ${sport}`),
    turn: (d) => log.push(`turn ${sport} ${d}`),
    setFigure: async (f) => void log.push(`figure ${sport} ${f}`),
    dispose: () => log.push(`dispose ${sport}`),
  });
  const mirror = new MirrorStage({
    open: async (_kit, sport) => {
      if (broken) throw new Error('pas de 3D');
      log.push(`open ${sport}`);
      return rider(sport);
    },
    drawn: (ok) => drawn.push(ok),
  });
  return { mirror, log, drawn };
}

describe('MirrorStage', () => {
  it('crée le coureur une fois, puis le repeint', async () => {
    const { mirror, log } = setup();
    mirror.show(kit, 'bike', 'm');
    mirror.show(kit, 'bike', 'f');
    await settled();
    expect(log).toEqual(['open bike', 'paint bike', 'figure bike m', 'paint bike', 'figure bike f']);
  });

  it('refait le coureur quand le sport change, au même angle', async () => {
    const { mirror, log } = setup();
    mirror.show(kit, 'bike', 'm');
    mirror.turn(45);
    await settled();
    log.length = 0;
    mirror.show(kit, 'run', 'm');
    await settled();
    expect(log).toEqual(['open run', 'dispose bike', 'paint run', 'turn run 45', 'figure run m']);
  });

  it('libère le coureur à la fermeture et repart de face', async () => {
    const { mirror, log } = setup();
    mirror.show(kit, 'bike', 'm');
    mirror.turn(90);
    mirror.close();
    await settled();
    expect(log).toContain('dispose bike');
    log.length = 0;
    mirror.show(kit, 'bike', 'm');
    await settled();
    expect(log).not.toContain('turn bike 90');
  });

  it('dit que le coureur ne peut pas être dessiné', async () => {
    const { mirror, drawn } = setup(true);
    mirror.show(kit, 'bike', 'm');
    await settled();
    expect(drawn).toEqual([true, false]);
  });
});
