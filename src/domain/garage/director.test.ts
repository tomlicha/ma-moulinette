import { describe, expect, it } from 'vitest';
import { passagePose } from './portal';
import { FIT_S } from './fit';
import { GarageDirector, PLANT_S, STRADDLE_S,TROT_SPEED, UNHOOK_S, WALK_SPEED, WRITE_S, type GarageFrame, BIKE_AHEAD_M } from './director';
import { BENCH, DESK, OBJECTS, SPOTS, type Box, type SpotId } from './layout';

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

  it('va au vélo et s’y penche pendant la recherche, sans toucher à la penderie', () => {
    const d = new GarageDirector();
    d.fetch('trainer', 'bike');
    const { frames, last } = run(d, 6);
    expect(frames.some((f) => f.speed > 0)).toBe(true);
    expect(last).toMatchObject({ x: SPOTS.bike.x, z: SPOTS.bike.z, yaw: SPOTS.bike.yaw, act: 'tend', doorOpen: 0, busy: true });
  });

  it('appareil trouvé : il l’installe sur place, puis revient', () => {
    const d = new GarageDirector();
    d.fetch('footpod', 'shoes');
    run(d, 5);
    d.fetchResult('footpod', true);
    const { frames, last, events } = run(d, 8);
    expect(events).toEqual([{ kind: 'installed', item: 'footpod' }]);
    const installedAt = frames.findIndex((f) => f.events.length > 0);
    // Il repart dans la même image (par la gauche du banc, déjà dans son cap) : quelques millimètres d'écart.
    expect(frames[installedAt]!.x).toBeCloseTo(SPOTS.shoes.x, 1);
    expect(frames[installedAt]!.z).toBeCloseTo(SPOTS.shoes.z, 1);
    expect(last).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, yaw: 0, act: 'idle', doorOpen: 0, busy: false });
  });

  it('recherche annulée : il se relève et revient, rien d’installé', () => {
    const d = new GarageDirector();
    d.fetch('treadmill', 'shoes');
    d.fetchResult('treadmill', false); // le résultat peut arriver avant lui
    const { frames, last, events } = run(d, 12);
    expect(frames.some((f) => f.x === SPOTS.shoes.x && f.z === SPOTS.shoes.z)).toBe(true);
    expect(frames.every((f) => f.doorOpen === 0)).toBe(true);
    expect(events).toEqual([]);
    expect(last).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, busy: false });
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
    d.fetch('trainer', 'bike');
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

  it('au vestiaire, un changement de sport écrit le tableau sur place : il ne quitte pas la penderie', () => {
    const d = new GarageDirector();
    d.setBoard('velo');
    d.dress();
    run(d, 8);
    d.write('course');
    const { frames, last } = run(d, 8);
    expect(frames.every((f) => f.x === SPOTS.dressing.x && f.z === SPOTS.dressing.z && f.speed === 0)).toBe(true);
    expect(last).toMatchObject({ act: 'model', board: { key: 'course', reveal: 1 } });
  });

  it('en route vers le vestiaire, le tableau change sans détour, et une écriture en attente est oubliée', () => {
    const d = new GarageDirector();
    d.setBoard('a');
    d.fetch('trainer', 'bike');
    d.write('b');
    d.dress();
    d.write('c');
    d.fetchResult('trainer', true);
    const { frames, last } = run(d, 20);
    expect(frames.some((f) => f.act === 'write' || f.board.key !== 'c')).toBe(false);
    expect(last).toMatchObject({ x: SPOTS.dressing.x, z: SPOTS.dressing.z, busy: false });
  });

  it('sa fiche ouverte, un changement de sport ne le déplace pas non plus', () => {
    const d = new GarageDirector();
    d.setBoard('velo');
    d.pose();
    d.write('course');
    const { frames, last } = run(d, 8);
    expect(frames.every((f) => f.atHome && f.speed === 0)).toBe(true);
    expect(last).toMatchObject({ act: 'model', board: { key: 'course', reveal: 1 } });
  });

  it('une même demande d’appareil n’est pas faite deux fois', () => {
    const d = new GarageDirector();
    d.fetch('hr', 'bike');
    d.fetch('hr', 'bike');
    d.fetchResult('hr', true);
    expect(run(d, 15).events).toEqual([{ kind: 'installed', item: 'hr' }]);
  });

  it('après un départ sorti, la scène cachée : de nouveau au mur, vélo sur le trainer, et un second départ repart', () => {
    const d = new GarageDirector();
    d.depart('bike');
    run(d, 10);
    d.go();
    expect(run(d, 5).events).toEqual([{ kind: 'gone' }]);
    d.backHome();
    const back = d.update(1 / 30);
    expect(back).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, exitDoor: false, bike: { on: 'trainer' }, chase: 0 });
    d.depart('bike');
    expect(run(d, 10).events).toEqual([{ kind: 'ready' }]);
  });

  it('backHome pendant l’attente (monde indisponible, scène cachée) : au mur aussi', () => {
    const d = new GarageDirector();
    d.depart('bike');
    run(d, 10);
    d.backHome();
    expect(d.update(1 / 30)).toMatchObject({ x: SPOTS.home.x, exitDoor: false, bike: { on: 'trainer' }, act: 'idle' });
  });

  it('« Rouler » : il part vers la porte sans écrire ce qui attendait', () => {
    const d = new GarageDirector();
    d.setBoard('a');
    d.write('b');
    d.depart('bike');
    const { last, events } = run(d, 10);
    expect(events).toEqual([{ kind: 'ready' }]);
    expect(last).toMatchObject({ x: SPOTS.exit.x, z: SPOTS.exit.z, board: { key: 'a' } });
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
    d.visit('wardrobe');
    run(d, 0.5);
    d.visit('computer');
    const { frames, last } = run(d, 8);
    expect(frames.some((f) => f.x === SPOTS.wardrobe.x)).toBe(false);
    expect(last).toMatchObject({ x: SPOTS.computer.x, z: SPOTS.computer.z });
  });

  it('un passage sans rester : il va voir et revient de lui-même', () => {
    const d = new GarageDirector();
    d.visit('shoes', false);
    const { frames, last } = run(d, 12);
    expect(frames.some((f) => f.x === SPOTS.shoes.x && f.z === SPOTS.shoes.z)).toBe(true);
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
    d.visit('wardrobe');
    run(d, 1);
    d.fetch('hr', 'bike');
    d.leave();
    d.fetchResult('hr', true);
    const { last, events } = run(d, 20);
    expect(events).toEqual([{ kind: 'installed', item: 'hr' }]);
    expect(last).toMatchObject({ atHome: true, busy: false });
  });

  it('d’un objet à l’autre, il ne traverse jamais le vélo, le banc ni le bureau', () => {
    const ids = Object.keys(SPOTS) as SpotId[];
    for (const from of ids) {
      for (const to of ids) {
        const d = new GarageDirector();
        d.visit(from);
        run(d, 20);
        d.visit(to);
        for (const f of run(d, 20).frames) {
          for (const o of [OBJECTS.bike, BENCH, DESK]) {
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
    d.visit('wardrobe');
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

describe('GarageDirector : le départ vers la route', () => {
  /** Le trainer posé au sol : la boîte du vélo, ramenée à y = 0. */
  const TRAINER: Box = OBJECTS.bike;
  const inside = (b: Box, x: number, z: number) => x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2];

  it('départ à vélo : décroche, pousse jusqu’à la porte, enjambe, attend', () => {
    const d = new GarageDirector();
    d.depart('bike');
    const { frames, last, events } = run(d, 12);
    expect(events).toEqual([{ kind: 'ready' }]);
    expect(frames.some((f) => f.act === 'push' && f.bike.on === 'hand' && f.speed > 0)).toBe(true);
    expect(last).toMatchObject({ x: SPOTS.exit.x, z: SPOTS.exit.z, yaw: Math.PI, act: 'wait', busy: false, exitDoor: true, bike: { on: 'ridden' } });
    // La poussée, du premier pas à la porte, tient en 2,5 s (l'approche du vélo depuis le mur n'y est pas).
    const pushes = frames.flatMap((f, i) => (f.act === 'push' ? [i] : []));
    expect((pushes.at(-1)! - pushes[0]! + 1) / 30).toBeLessThanOrEqual(2.5);
    const unhook = frames.filter((f) => f.act === 'unhook').length / 30;
    const straddle = frames.filter((f) => f.act === 'straddle').length / 30;
    expect(unhook).toBeCloseTo(UNHOOK_S, 1);
    expect(straddle).toBeCloseTo(STRADDLE_S, 1);
  });

  it('en attendant, il ne bouge pas', () => {
    const d = new GarageDirector();
    d.depart('bike');
    const before = run(d, 12).last;
    const { frames, last } = run(d, 10);
    expect(frames.every((f) => f.speed === 0 && f.busy === false)).toBe(true);
    expect(last).toMatchObject({ x: before.x, z: before.z, yaw: before.yaw, speed: 0 });
    expect(last.waitS - before.waitS).toBeCloseTo(10, 0);
  });

  it('pendant la poussée, le vélo quitte son support et ne traverse pas le bureau', () => {
    const d = new GarageDirector();
    d.depart('bike');
    const hand = run(d, 12).frames.flatMap((f) => (f.bike.on === 'hand' ? [f.bike] : []));
    expect(hand.length).toBeGreaterThan(15);
    expect(inside(TRAINER, hand.at(-1)!.x, hand.at(-1)!.z)).toBe(false);
    for (const b of hand) {
      expect(inside(DESK, b.x, b.z), `bureau ${b.x} ${b.z}`).toBe(false);
    }
  });

  it('il part : la caméra passe sur la poursuite, il sort', () => {
    const d = new GarageDirector();
    d.depart('bike');
    const arrived = run(d, 12).last;
    d.go();
    const { frames, events } = run(d, 8);
    expect(events).toEqual([{ kind: 'gone' }]);
    const chase = frames.map((f) => f.chase);
    expect(chase[0]).toBeLessThan(0.1);
    expect(chase).toEqual([...chase].sort((a, b) => a - b));
    expect(chase.at(-1)).toBe(1);
    const zs = frames.map((f) => f.z);
    expect(zs).toEqual([...zs].sort((a, b) => b - a));
    expect(zs.at(-1)!).toBeLessThanOrEqual(passagePose().z);
    // Il sort jusqu’au passage : la caméra, à CHASE_BACK_M derrière, passe la porte à ce moment-là, déjà en poursuite.
    const out = zs.findIndex((z) => z <= passagePose().z);
    expect(zs[out - 1]!).toBeGreaterThan(passagePose().z);
    expect(frames[out]!.chase).toBe(1);
    expect(frames.every((f) => f.x === SPOTS.exit.x)).toBe(true);
    expect(frames.every((f) => Math.abs(f.x - arrived.x) < 1e-6 && f.bike.on === 'ridden' && f.exitDoor)).toBe(true);
    expect(frames.some((f) => f.act === 'ride' && f.speed > 0)).toBe(true);
    expect(frames.at(-1)).toMatchObject({ speed: 0, busy: false });
  });

  for (const sport of ['bike', 'run'] as const) {
    it(`${sport} : il freine et s'arrête pile à la place du passage, puis pose le pied avant gone`, () => {
      const d = new GarageDirector();
      d.depart(sport);
      run(d, 12);
      d.go();
      const { frames } = run(d, 8);
      expect(frames.every((f) => f.z >= passagePose().z - 1e-9)).toBe(true);
      const stopped = frames.findIndex((f) => f.z === passagePose().z);
      const goneAt = frames.findIndex((f) => f.events.some((e) => e.kind === 'gone'));
      expect(frames[stopped]!.speed).toBeLessThanOrEqual(0.3);
      expect(goneAt - stopped).toBeGreaterThanOrEqual(Math.floor(PLANT_S * 30) - 1);
      expect(frames[goneAt]!).toMatchObject({ speed: 0, grounded: 1, act: 'ride', chase: 1 });
      expect(frames[0]!.grounded).toBe(0);
      d.backHome();
      expect(d.update(0.1).grounded).toBe(0);
    });
  }

  it('go avant d’attendre est ignoré', () => {
    const d = new GarageDirector();
    d.depart('bike');
    run(d, 1);
    d.go();
    const { frames, last, events } = run(d, 11);
    expect(frames.some((f) => f.act === 'ride')).toBe(false);
    expect(events).toEqual([{ kind: 'ready' }]);
    expect(last.act).toBe('wait');
  });

  it('il prend le vélo là où il est et va à la porte sans revenir sur ses pas ni faire de tour', () => {
    const d = new GarageDirector();
    d.depart('bike');
    const { frames } = run(d, 12);
    const held = frames.filter((f) => f.bike.on !== 'trainer');
    const xs = held.map((f) => (f.bike.on === 'trainer' ? 0 : f.bike.x));
    // Le pivot du vélo sur son support : il ne recule ni à la prise, ni en route.
    expect(Math.min(...xs)).toBeGreaterThan(0.95);
    const turned = held.slice(1).reduce((t, f, i) => t + Math.abs(Math.atan2(Math.sin(f.yaw - held[i]!.yaw), Math.cos(f.yaw - held[i]!.yaw))), 0);
    // Un seul virage, du travers vers la porte : un quart de tour, et de quoi ajuster.
    expect(turned).toBeLessThan((Math.PI / 2) * 1.3);
  });

  it('Annuler : le vélo revient d’un coup, il retourne au mur', () => {
    const d = new GarageDirector();
    d.depart('bike');
    let pushing = false;
    for (let k = 0; k < 600 && !pushing; k++) pushing = d.update(1 / 30).act === 'push';
    expect(pushing).toBe(true);
    d.cancelDepart();
    const { frames, last } = run(d, 10);
    expect(frames[0]).toMatchObject({ bike: { on: 'trainer' }, exitDoor: false });
    expect(frames.every((f) => f.bike.on === 'trainer' && !f.exitDoor)).toBe(true);
    expect(last).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, yaw: 0, busy: false, bike: { on: 'trainer' } });
  });

  it('Annuler à l’attente : retour au mur, plus d’attente', () => {
    const d = new GarageDirector();
    d.depart('bike');
    run(d, 12);
    expect(d.waiting).toBe(true);
    d.cancelDepart();
    const { last } = run(d, 10);
    expect(d.waiting).toBe(false);
    expect(last).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, busy: false, exitDoor: false, bike: { on: 'trainer' } });
  });

  it('course à pied : il trottine jusqu’à la porte, sans vélo', () => {
    const d = new GarageDirector();
    d.depart('run');
    const { frames, last, events } = run(d, 10);
    expect(events).toEqual([{ kind: 'ready' }]);
    expect(Math.max(...frames.map((f) => f.speed))).toBeCloseTo(TROT_SPEED, 1);
    expect(frames.every((f) => f.bike.on === 'trainer')).toBe(true);
    expect(last).toMatchObject({ x: SPOTS.exit.x, z: SPOTS.exit.z, yaw: Math.PI, busy: false, exitDoor: true });
  });

  it('course à pied : il part en accélérant, sans dépasser 3 m/s', () => {
    const d = new GarageDirector();
    d.depart('run');
    run(d, 10);
    d.go();
    const { frames, events } = run(d, 12);
    expect(events).toEqual([{ kind: 'gone' }]);
    expect(Math.max(...frames.map((f) => f.speed))).toBeLessThanOrEqual(3);
    const gone = frames.findIndex((f) => f.z <= passagePose().z);
    expect(gone).toBeGreaterThan(0);
    expect(frames[gone]!.chase).toBe(1);
  });

  it('un appareil promis arrive quand même ; les visites tombent', () => {
    const d = new GarageDirector();
    d.fetch('hr', 'bike');
    d.visit('poster');
    d.depart('run');
    d.fetchResult('hr', true);
    const { events } = run(d, 20);
    expect(events).toContainEqual({ kind: 'installed', item: 'hr' });
  });
});

describe('GarageDirector : le vestiaire', () => {
  it('la scène cachée vestiaire ouvert (sortie lancée au pédalage) : au retour, il est déjà au mur, penderie fermée', () => {
    const d = new GarageDirector();
    d.dress();
    run(d, 10);
    d.leave();
    d.backHome();
    const f = d.update(1 / 30);
    expect(f).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, doorOpen: 0, act: 'idle' });
    expect(d.busy).toBe(false);
  });

  it('va devant la penderie, s’y retourne face à la caméra et n’en bouge pas', () => {
    const d = new GarageDirector();
    d.dress();
    const { frames, last } = run(d, 10);
    expect(frames.every((f) => f.doorOpen === 0)).toBe(true);
    expect(frames.some((f) => f.x === SPOTS.wardrobe.x && f.z === SPOTS.wardrobe.z)).toBe(true);
    expect(SPOTS.dressing).toMatchObject({ x: SPOTS.wardrobe.x, z: SPOTS.wardrobe.z });
    expect(last).toMatchObject({ x: SPOTS.dressing.x, z: SPOTS.dressing.z, yaw: 0, doorOpen: 0, act: 'model', busy: false, fit: null });
  });

  it('un geste d’essai remplace le précédent et dure FIT_S', () => {
    const d = new GarageDirector();
    d.dress();
    run(d, 10);
    d.fit('torso');
    expect(run(d, 0.3).last.fit?.gesture).toBe('torso');
    d.fit('head');
    const f = d.update(1 / 60);
    expect(f.act).toBe('fit');
    expect(f.fit?.gesture).toBe('head');
    expect(f.fit!.phase).toBeLessThan(0.1);
    const { last } = run(d, FIT_S + 0.1);
    expect(last).toMatchObject({ act: 'model', fit: null, x: SPOTS.dressing.x, z: SPOTS.dressing.z });
  });

  it('fit sans être au vestiaire ne fait rien', () => {
    const d = new GarageDirector();
    d.fit('head');
    expect(run(d, 1).frames.every((f) => f.fit === null && f.act === 'idle')).toBe(true);
  });

  it('se tourne vers le vélo, puis revient face à la caméra', () => {
    const d = new GarageDirector();
    d.dress();
    run(d, 10);
    d.turnTo('bike');
    const bx = (OBJECTS.bike.min[0] + OBJECTS.bike.max[0]) / 2;
    const bz = (OBJECTS.bike.min[2] + OBJECTS.bike.max[2]) / 2;
    expect(run(d, 2).last.yaw).toBeCloseTo(Math.atan2(bx - SPOTS.dressing.x, bz - SPOTS.dressing.z), 5);
    d.turnTo('camera');
    expect(run(d, 2).last).toMatchObject({ yaw: 0, act: 'model', x: SPOTS.dressing.x });
  });

  it('leave le ramène au mur, et il ne pose plus', () => {
    const d = new GarageDirector();
    d.dress();
    run(d, 10);
    d.leave();
    const { last } = run(d, 10);
    expect(last).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, act: 'idle', atHome: true, busy: false });
  });

  it('pose : sa fiche ouverte, il se redresse là où il est, sans marcher', () => {
    const d = new GarageDirector();
    d.pose();
    const { frames, last } = run(d, 2);
    expect(frames.every((f) => f.speed === 0 && f.x === SPOTS.home.x && f.z === SPOTS.home.z)).toBe(true);
    expect(last).toMatchObject({ act: 'model', yaw: 0, busy: false });
    d.unpose();
    expect(run(d, 1).last).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, act: 'idle', atHome: true });
  });

  it('pose pendant qu’il rentre : il finit son chemin, puis pose', () => {
    const d = new GarageDirector();
    d.dress();
    run(d, 10);
    d.leave();
    d.pose();
    const { frames, last } = run(d, 10);
    expect(frames.some((f) => f.speed > 0 && f.act === 'idle')).toBe(true);
    expect(last).toMatchObject({ x: SPOTS.home.x, z: SPOTS.home.z, yaw: 0, act: 'model' });
  });

  it('dress(true) le pose devant la penderie sans trajet', () => {
    const d = new GarageDirector();
    d.dress(true);
    const f = d.update(0);
    expect(f).toMatchObject({ x: SPOTS.dressing.x, z: SPOTS.dressing.z, yaw: 0, doorOpen: 0, act: 'model', busy: false });
  });
});

describe('tenir le vélo', () => {
  const run = () => {
    const d = new GarageDirector();
    d.depart('bike');
    return Array.from({ length: 600 }, () => d.update(1 / 60));
  };
  /** Ce dont le personnage devance le pied du vélo, selon son cap. */
  const ahead = (f: ReturnType<typeof run>[number]) => (f.bike.on === 'trainer' ? 0 : (f.x - f.bike.x) * Math.sin(f.yaw) + (f.z - f.bike.z) * Math.cos(f.yaw));

  it('en poussant, il est à hauteur du guidon, pas du pédalier', () => {
    const pushed = run().filter((f) => f.act === 'push');
    expect(pushed.length).toBeGreaterThan(10);
    for (const f of pushed) expect(ahead(f)).toBeCloseTo(BIKE_AHEAD_M, 5);
  });

  it('en l’enjambant, c’est lui qui vient sur le vélo : le vélo ne bouge plus', () => {
    const frames = run().filter((f) => f.act === 'straddle' || f.act === 'wait');
    const places = frames.map((f) => (f.bike.on === 'trainer' ? { x: NaN, z: NaN } : f.bike));
    for (const p of places) {
      expect(p.x).toBeCloseTo(SPOTS.exit.x, 5);
      expect(p.z).toBeCloseTo(SPOTS.exit.z, 5);
    }
    expect(ahead(frames.at(-1)!)).toBeCloseTo(0, 5);
  });

  it('l’enjambement avance de 0 à 1, puis reste à 1', () => {
    const frames = run();
    const straddling = frames.filter((f) => f.act === 'straddle').map((f) => f.mount);
    expect(straddling.length).toBeGreaterThan(50);
    expect(straddling).toEqual([...straddling].sort((a, b) => a - b));
    expect(frames.find((f) => f.act === 'push')!.mount).toBe(0);
    expect(frames.at(-1)!.mount).toBe(1);
  });
});
