import { describe, expect, it } from 'vitest';
import { GarageAttention } from './garage-attention';

/** Un écran factice : `set` change ce qui est ouvert et prévient ceux qui regardent. */
function setup() {
  let open = false;
  let watcher: (() => void) | undefined;
  let left = 0;
  const attention = new GarageAttention(
    { anyOpen: () => open, watch: (cb) => ((watcher = cb), () => (watcher = undefined)) },
    () => left++,
  );
  const set = (v: boolean) => ((open = v), watcher?.());
  return { attention, set, left: () => left, watching: () => !!watcher };
}

describe('GarageAttention', () => {
  it('prévient quand ce que l’objet a ouvert se referme, puis cesse de regarder', () => {
    const s = setup();
    s.attention.follow();
    s.set(true);
    expect(s.left()).toBe(0);
    s.set(false);
    expect(s.left()).toBe(1);
    expect(s.watching()).toBe(false);
  });

  it('une fenêtre chargée à part : attend qu’elle s’ouvre avant de guetter sa fermeture', () => {
    const s = setup();
    s.attention.follow();
    s.set(false);
    expect(s.left()).toBe(0);
    s.set(true);
    s.set(false);
    expect(s.left()).toBe(1);
  });

  it('déjà ouvert au moment de suivre', () => {
    const s = setup();
    s.set(true);
    s.attention.follow();
    s.set(false);
    expect(s.left()).toBe(1);
  });
});
