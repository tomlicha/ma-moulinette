import { describe, expect, it, vi } from 'vitest';
import { BaladeRide, MATE_SILENCE_MS } from './balade-ride';

function setup(slots = [1, 2, 3]) {
  let now = 0;
  let members = slots;
  const say = vi.fn();
  const balade = new BaladeRide({ now: () => now, say, members: () => members.map((slot) => ({ slot })), selfSlot: () => 1 });
  return { balade, say, advance: (ms: number) => (now += ms), leave: (slot: number) => (members = members.filter((s) => s !== slot)) };
}

describe('BaladeRide', () => {
  it('annonce ma distance au plus une fois par seconde, avec si je pédale', () => {
    const { balade, say, advance } = setup();
    balade.tick(10, 200);
    advance(500);
    balade.tick(14, 200);
    advance(500);
    balade.tick(18, 0);
    expect(say.mock.calls).toEqual([[10, true], [18, false]]);
  });

  it('aide quand je suis derrière le gros du groupe, et dit l’écart', () => {
    const { balade } = setup();
    balade.hear(2, 600, true);
    balade.hear(3, 610, true);
    expect(balade.tick(500, 200)).toEqual({ help: 0.5, gapM: -100 });
    expect(balade.tick(670, 200)).toEqual({ help: 0, gapM: 60 });
  });

  it('à deux, celui de devant parti au-delà de 150 m n’aide plus', () => {
    const { balade } = setup([1, 2]);
    balade.hear(2, 600, true);
    expect(balade.tick(500, 200)).toEqual({ help: 0.5, gapM: -100 });
    expect(balade.tick(400, 200)).toEqual({ help: 0, gapM: -200 });
  });

  it('personne à rejoindre : ni aide ni écart', () => {
    const { balade } = setup();
    expect(balade.tick(100, 200)).toEqual({ help: 0 });
    balade.hear(1, 900, true); // mon propre numéro : ne compte pas
    expect(balade.tick(100, 200)).toEqual({ help: 0 });
  });

  it('oublie qui s’est tu depuis 10 s, et qui n’est plus membre', () => {
    const { balade, advance, leave } = setup();
    balade.hear(2, 600, true);
    balade.hear(3, 600, true);
    leave(3);
    expect(balade.tick(500, 200).gapM).toBe(-100);
    expect(balade.joinAt()).toBe(600);
    advance(MATE_SILENCE_MS);
    expect(balade.tick(500, 200)).toEqual({ help: 0 });
    expect(balade.joinAt()).toBeUndefined();
  });

  it('où rejoindre : le gros du groupe sans moi ; personne ne pédale, le plus loin', () => {
    const { balade } = setup([1, 2, 3, 4]);
    expect(balade.joinAt()).toBeUndefined();
    balade.hear(2, 200, false);
    balade.hear(3, 700, false);
    expect(balade.joinAt()).toBe(700);
    balade.hear(2, 200, true);
    expect(balade.joinAt()).toBe(200);
    balade.hear(3, 700, true);
    balade.hear(4, 500, true);
    expect(balade.joinAt()).toBe(500);
  });

  it('une remise à zéro oublie tout', () => {
    const { balade, say } = setup();
    balade.hear(2, 600, true);
    balade.tick(0, 200);
    balade.reset();
    expect(balade.tick(0, 200)).toEqual({ help: 0 });
    expect(say).toHaveBeenCalledTimes(2);
  });
});
