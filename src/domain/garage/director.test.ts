import { describe, expect, it } from 'vitest';
import { GarageDirector, WALK_SPEED, WRITE_S, type GarageFrame } from './director';
import { DESK, OBJECTS, SPOTS, type SpotId } from './layout';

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

  it('un objet touché : il y va, reste debout devant, puis revient s’adosser quand on le laisse', () => {
    const d = new GarageDirector();
    d.visit('poster');
    const there = run(d, 6).last;
    expect(there).toMatchObject({ x: SPOTS.poster.x, z: SPOTS.poster.z, yaw: SPOTS.poster.yaw, atHome: false, busy: false });
    d.leave();
    expect(run(d, 6).last).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, yaw: 0, atHome: true, busy: false });
  });

  it('un autre objet touché en route : il change de cap sans finir le premier trajet', () => {
    const d = new GarageDirector();
    d.visit('locker');
    run(d, 0.5);
    d.visit('computer');
    const { frames, last } = run(d, 8);
    expect(frames.some((f) => f.x === SPOTS.locker.x)).toBe(false);
    expect(last).toMatchObject({ x: SPOTS.computer.x, z: SPOTS.computer.z });
  });

  it('un passage sans rester : il va voir et revient de lui-même', () => {
    const d = new GarageDirector();
    d.visit('treadmill', false);
    const { frames, last } = run(d, 12);
    expect(frames.some((f) => f.x === SPOTS.treadmill.x && f.z === SPOTS.treadmill.z)).toBe(true);
    expect(last).toMatchObject({ atHome: true, busy: false });
  });

  it('écrire pendant qu’il est au tableau : il y reste après avoir écrit', () => {
    const d = new GarageDirector();
    d.visit('board');
    run(d, 4);
    d.write('x');
    expect(run(d, 6).last).toMatchObject({ x: SPOTS.board.x, board: { key: 'x', reveal: 1 }, busy: false });
  });

  it('aller chercher un appareil en quittant le placard : il fait le trajet puis revient s’adosser', () => {
    const d = new GarageDirector();
    d.visit('locker');
    run(d, 1);
    d.fetch('hr');
    d.leave();
    d.fetchResult('hr', true);
    const { last, events } = run(d, 20);
    expect(events).toEqual([{ kind: 'installed', item: 'hr' }]);
    expect(last).toMatchObject({ atHome: true, busy: false });
  });

  it('d’un objet à l’autre, il ne traverse jamais le vélo ni le bureau', () => {
    const ids = Object.keys(SPOTS) as SpotId[];
    for (const from of ids) {
      for (const to of ids) {
        const d = new GarageDirector();
        d.visit(from);
        run(d, 20);
        d.visit(to);
        for (const f of run(d, 20).frames) {
          for (const o of [OBJECTS.bike, DESK]) {
            const inside = f.x > o.min[0] && f.x < o.max[0] && f.z > o.min[2] && f.z < o.max[2];
            expect(inside, `${from} → ${to} en (${f.x.toFixed(2)}, ${f.z.toFixed(2)})`).toBe(false);
          }
        }
      }
    }
  });

  it('il prend son élan et ralentit avant d’arriver', () => {
    const d = new GarageDirector();
    d.visit('computer');
    const speeds = run(d, 6).frames.map((f) => f.speed).filter((v) => v > 0);
    expect(speeds[0]).toBeLessThan(WALK_SPEED * 0.4);
    expect(speeds[speeds.length - 1]).toBeLessThan(WALK_SPEED * 0.5);
    expect(Math.max(...speeds)).toBeCloseTo(WALK_SPEED, 5);
    for (let k = 1; k < speeds.length; k++) expect(speeds[k]! - speeds[k - 1]!).toBeLessThan(WALK_SPEED * 0.2);
  });

  it('il marche vers où il regarde : tourné ailleurs, il pivote avant d’avancer', () => {
    const ids = Object.keys(SPOTS) as SpotId[];
    for (const to of ids) {
      const d = new GarageDirector();
      d.visit(to);
      let before = d.update(0);
      for (const f of run(d, 8).frames) {
        const dx = f.x - before.x;
        const dz = f.z - before.z;
        if (Math.hypot(dx, dz) > 0.005) expect(Math.cos(Math.atan2(dx, dz) - f.yaw), to).toBeGreaterThan(0.3);
        before = f;
      }
    }
  });

  it('il dit à quelle vitesse il tourne', () => {
    const d = new GarageDirector();
    expect(d.update(1 / 30).turn).toBe(0);
    d.visit('locker');
    const first = d.update(1 / 30);
    expect(Math.abs(first.turn)).toBeGreaterThan(1);
    expect(first.speed).toBeLessThan(0.15);
    expect(run(d, 8).last.turn).toBe(0);
  });

  it('un grand pas de temps joue plusieurs étapes d’un coup', () => {
    const d = new GarageDirector();
    d.write('x');
    const f = d.update(60);
    expect(f).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, board: { key: 'x', reveal: 1 }, busy: false });
  });
});
