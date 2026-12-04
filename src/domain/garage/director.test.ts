import { describe, expect, it } from 'vitest';
import { GarageDirector, WRITE_S, type GarageFrame } from './director';
import { SPOTS } from './layout';

/** Fait avancer le metteur en scène par pas de 1/30 s pendant `s` secondes ; rend les images et tous les événements. */
function run(d: GarageDirector, s: number) {
  const frames: GarageFrame[] = [];
  for (let t = 0; t < s; t += 1 / 30) frames.push(d.update(1 / 30));
  return { frames, last: frames[frames.length - 1]!, events: frames.flatMap((f) => f.events) };
}

describe('GarageDirector', () => {
  it('au repos, le personnage attend face à la caméra', () => {
    const d = new GarageDirector();
    const f = d.update(1);
    expect(f).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, yaw: 0, speed: 0, act: 'idle', doorOpen: 0, busy: false });
  });

  it('va au placard, l’ouvre et attend le résultat de la recherche, porte ouverte', () => {
    const d = new GarageDirector();
    d.fetch('trainer');
    const { frames, last } = run(d, 6);
    expect(frames.some((f) => f.speed > 0)).toBe(true);
    expect(last).toMatchObject({ x: SPOTS.locker.x, z: SPOTS.locker.z, yaw: SPOTS.locker.yaw, doorOpen: 1, carrying: null, busy: true });
  });

  it('appareil trouvé : il le prend, referme, revient et l’installe', () => {
    const d = new GarageDirector();
    d.fetch('hr');
    run(d, 5);
    d.fetchResult('hr', true);
    const { frames, last, events } = run(d, 8);
    expect(frames.some((f) => f.carrying === 'hr' && f.act === 'carry' && f.speed > 0)).toBe(true);
    expect(events).toEqual([{ kind: 'installed', item: 'hr' }]);
    expect(last).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, yaw: 0, doorOpen: 0, carrying: null, busy: false });
  });

  it('recherche annulée : il referme le placard et revient les mains vides', () => {
    const d = new GarageDirector();
    d.fetch('treadmill');
    d.fetchResult('treadmill', false); // le résultat peut arriver avant lui
    const { frames, last, events } = run(d, 12);
    expect(Math.max(...frames.map((f) => f.doorOpen))).toBeGreaterThan(0.9);
    expect(frames.some((f) => f.carrying)).toBe(false);
    expect(events).toEqual([]);
    expect(last).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, doorOpen: 0, busy: false });
  });

  it('écrit la séance au tableau : le tracé avance pendant l’écriture, puis il revient', () => {
    const d = new GarageDirector();
    d.setBoard('');
    d.write('sample:sweet-spot');
    const { frames, last } = run(d, 8);
    const writing = frames.filter((f) => f.act === 'write');
    expect(writing.length).toBeGreaterThan(WRITE_S * 30 * 0.9);
    expect(writing.every((f) => f.board.key === 'sample:sweet-spot' && f.x === SPOTS.board.x)).toBe(true);
    const reveals = writing.map((f) => f.board.reveal);
    expect(reveals).toEqual([...reveals].sort((a, b) => a - b));
    expect(last).toMatchObject({ board: { key: 'sample:sweet-spot', reveal: 1 }, x: SPOTS.home.x, busy: false });
  });

  it('avant d’écrire, le tableau garde l’ancienne séance ; deux choix rapides n’en écrivent que le dernier en attente', () => {
    const d = new GarageDirector();
    d.setBoard('a');
    d.fetch('trainer');
    d.write('b');
    d.write('c');
    const first = run(d, 2).last;
    expect(first.board).toEqual({ key: 'a', reveal: 1 });
    d.fetchResult('trainer', true);
    const { frames, last } = run(d, 20);
    expect(frames.some((f) => f.board.key === 'b')).toBe(false);
    expect(last.board).toEqual({ key: 'c', reveal: 1 });
  });

  it('ne réécrit pas ce qui est déjà au tableau', () => {
    const d = new GarageDirector();
    d.setBoard('a');
    d.write('a');
    expect(d.busy).toBe(false);
  });

  it('une même demande d’appareil n’est pas faite deux fois', () => {
    const d = new GarageDirector();
    d.fetch('hr');
    d.fetch('hr');
    d.fetchResult('hr', true);
    expect(run(d, 15).events).toEqual([{ kind: 'installed', item: 'hr' }]);
  });

  it('monte sur le vélo : il y va et le signale, sans écrire ce qui attendait', () => {
    const d = new GarageDirector();
    d.setBoard('a');
    d.write('b');
    d.mount();
    const { last, events } = run(d, 3);
    expect(events).toEqual([{ kind: 'mounted' }]);
    expect(last).toMatchObject({ x: SPOTS.bike.x, z: SPOTS.bike.z, yaw: SPOTS.bike.yaw, board: { key: 'a' } });
  });

  it('un grand pas de temps joue plusieurs étapes d’un coup', () => {
    const d = new GarageDirector();
    d.write('x');
    const f = d.update(60);
    expect(f).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, board: { key: 'x', reveal: 1 }, busy: false });
  });
});
