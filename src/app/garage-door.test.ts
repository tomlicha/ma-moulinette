import { describe, expect, it } from 'vitest';
import type { Visitor } from '../domain/garage/visitors';
import { GarageDoor, type DoorState } from './garage-door';

const lea: Visitor = { slot: 4, name: 'Léa', friend: true, riding: true, open: true };

function setup(block?: string) {
  let riders: Visitor[] = [];
  let changed: () => void = () => {};
  let timer: (() => void) | undefined;
  let asked = 0;
  const joined: number[] = [];
  const states: DoorState[] = [];
  const door = new GarageDoor(
    {
      connected: () => true,
      riders: () => riders,
      refresh: () => asked++,
      onChange: (cb) => (changed = cb),
      blockReason: () => block,
      join: (slot) => joined.push(slot),
    },
    { setTimer: (cb) => (timer = cb), clearTimer: () => (timer = undefined) },
    (s) => states.push(s),
  );
  return { door, states, joined, asked: () => asked, tick: () => timer?.(), waiting: () => !!timer, answer: (r: Visitor[]) => ((riders = r), changed()) };
}

describe('GarageDoor', () => {
  it('ouverte, elle demande qui est en ligne, puis redemande tant qu’elle l’est', () => {
    const s = setup();
    s.door.toggle();
    expect(s.asked()).toBe(1);
    s.tick();
    expect(s.asked()).toBe(2);
    s.door.close();
    expect(s.waiting()).toBe(false);
    expect(s.states.at(-1)!.open).toBe(false);
  });

  it('montre les amis dès que la salle répond ; fermée, elle publie qui est dehors', () => {
    const s = setup();
    s.answer([lea]);
    expect(s.states.at(-1)).toMatchObject({ open: false, shown: [lea] });
    s.door.toggle();
    expect(s.states.at(-1)!.shown).toEqual([lea]);
    s.answer([]);
    expect(s.states.at(-1)!.shown).toEqual([]);
  });

  it('un coup d’œil demande une fois qui est en ligne, sans minuterie', () => {
    const s = setup();
    s.door.look();
    expect(s.asked()).toBe(1);
    expect(s.waiting()).toBe(false);
    expect(s.door.open).toBe(false);
  });

  it('toucher un ami qui roule le fait rejoindre ; la porte se referme', () => {
    const s = setup();
    s.answer([lea]);
    s.door.toggle();
    s.door.pick(4);
    expect(s.joined).toEqual([4]);
    expect(s.door.open).toBe(false);
  });

  it('sinon elle dit pourquoi on ne peut pas', () => {
    const blocked = setup('Connecte ton home trainer.');
    blocked.answer([lea]);
    blocked.door.toggle();
    blocked.door.pick(4);
    expect(blocked.joined).toEqual([]);
    expect(blocked.states.at(-1)!.notice).toBe('Connecte ton home trainer.');
    const idle = setup();
    idle.answer([{ ...lea, riding: false }]);
    idle.door.toggle();
    idle.door.pick(4);
    expect(idle.joined).toEqual([]);
    expect(idle.states.at(-1)!.notice).toBe('Léa ne roule pas pour le moment.');
  });
});
