import { describe, expect, it } from 'vitest';
import type { GarageFrame } from '../domain/garage/director';
import { SPOTS, type GarageItem } from '../domain/garage/layout';
import { GarageStage, type GarageScreen } from './garage-stage';

/** Une scène factice qui retient ce qu'on lui montre, et une horloge d'images pilotée à la main. */
function setup(reducedMotion = false, idleWakeMs: number | undefined = undefined) {
  const shown: { items: Record<GarageItem, boolean>[]; frames: GarageFrame[]; dts: number[] } = { items: [], frames: [], dts: [] };
  const screen: GarageScreen = {
    setItems: (items) => shown.items.push({ ...items }),
    show: (f, dt) => (shown.frames.push(f), shown.dts.push(dt)),
    settling: false,
    idleWakeMs,
  };
  let pending: ((t: number) => void) | undefined;
  let timer: { at: number; cb: () => void } | undefined;
  let now = 0;
  const stage = new GarageStage({
    requestFrame: (cb) => ((pending = cb), 1),
    cancelFrame: () => (pending = undefined),
    setTimer: (cb, ms) => (timer = { at: now + ms, cb }),
    clearTimer: () => (timer = undefined),
    reducedMotion,
  });
  /** Joue `s` secondes à `fps` images par seconde (la minuterie part à son heure). */
  const play = async (s: number, fps = 60) => {
    for (let k = 0; k < s * fps; k++) {
      await Promise.resolve();
      now += 1000 / fps;
      if (timer && timer.at <= now) {
        const t = timer;
        timer = undefined;
        t.cb();
      }
      const cb = pending;
      pending = undefined;
      cb?.(now);
    }
  };
  return { stage, screen, shown, play, idle: () => pending === undefined && timer === undefined };
}

const owned = (o: Partial<Record<GarageItem, boolean>> = {}) => ({ trainer: false, hr: false, footpod: false, treadmill: false, ...o });

describe('GarageStage', () => {
  describe('couverte par un écran (la carte des parcours)', () => {
    it('ne demande plus d’image, et reprend d’elle-même une fois découverte', async () => {
      const { stage, screen, shown, play, idle } = setup();
      stage.attach(screen);
      stage.setActive(true);
      stage.redraw();
      stage.setCovered(true);
      expect(idle()).toBe(true);
      stage.redraw();
      await play(1);
      expect(shown.frames).toHaveLength(0);
      stage.setCovered(false);
      await play(1);
      expect(shown.frames.length).toBeGreaterThan(0);
    });

    it('ne ramène pas le personnage au mur, à l’inverse d’un accueil caché', async () => {
      const { stage, screen, play } = setup();
      stage.attach(screen);
      stage.setActive(true);
      stage.visit('board');
      await play(1.5);
      expect(stage.frame!.atHome).toBe(false);
      stage.setCovered(true);
      stage.setCovered(false);
      await play(0.05);
      expect(stage.frame!.atHome).toBe(false);
    });
  });

  it('rien n’est dessiné tant que l’accueil est caché', async () => {
    const { stage, screen, shown, play } = setup();
    stage.attach(screen);
    await play(1);
    expect(shown.frames).toHaveLength(0);
    stage.setActive(true);
    await play(1);
    expect(shown.frames.length).toBeGreaterThan(0);
  });

  it('au repos, plus aucune image', async () => {
    const { stage, screen, shown, play, idle } = setup();
    stage.attach(screen);
    stage.setActive(true);
    await play(2);
    expect(shown.frames).toHaveLength(1);
    expect(idle()).toBe(true);
  });

  it('au repos, le prochain coup d’œil réveille la scène, qui compte tout le temps passé', async () => {
    const { stage, screen, shown, play } = setup(false, 3000);
    stage.attach(screen);
    stage.setActive(true);
    await play(2.9);
    expect(shown.frames).toHaveLength(1);
    await play(0.2);
    expect(shown.frames).toHaveLength(2);
    expect(shown.dts[1]).toBeCloseTo(3, 1);
  });

  it('une demande pendant le repos ne fait pas sauter le personnage du temps passé', async () => {
    const { stage, screen, shown, play } = setup(false, 3000);
    stage.attach(screen);
    stage.setActive(true);
    await play(1);
    stage.write('a');
    stage.write('b');
    await play(0.1);
    expect(Math.max(...shown.dts)).toBeLessThanOrEqual(0.1);
  });

  it('un appareil qu’on va chercher n’apparaît qu’une fois rapporté, même si la connexion aboutit avant', async () => {
    const { stage, screen, shown, play } = setup();
    stage.attach(screen);
    stage.setActive(true);
    let found!: (ok: boolean) => void;
    stage.fetch('trainer', 'bike', new Promise((ok) => (found = ok)));
    await play(3);
    stage.setOwned(owned({ trainer: true })); // la connexion aboutit pendant qu'il est au placard
    expect(shown.items.at(-1)!.trainer).toBe(false);
    found(true);
    await play(8);
    expect(shown.items.at(-1)!.trainer).toBe(true);
    expect(shown.frames.flatMap((f) => f.events)).toEqual([{ kind: 'installed', item: 'trainer' }]);
  });

  it('recherche annulée : il revient les mains vides, rien n’apparaît', async () => {
    const { stage, screen, shown, play } = setup();
    stage.attach(screen);
    stage.setActive(true);
    stage.fetch('hr', 'bike', Promise.resolve(false));
    await play(12);
    expect(shown.items.at(-1)!.hr).toBe(false);
    expect(shown.frames.at(-1)!.busy).toBe(false);
  });

  it('la première séance est déjà au tableau ; la suivante s’écrit', async () => {
    const { stage, screen, shown, play } = setup();
    stage.attach(screen);
    stage.setActive(true);
    stage.write('a');
    await play(0.2);
    expect(shown.frames.at(-1)!.board).toEqual({ key: 'a', reveal: 1 });
    stage.write('b');
    await play(0.3);
    expect(shown.frames.at(-1)!.board.key).toBe('a'); // il marche encore vers le tableau
    await play(6);
    expect(shown.frames.at(-1)!.board).toEqual({ key: 'b', reveal: 1 });
    expect(shown.frames.some((f) => f.act === 'write')).toBe(true);
  });

  it('mouvements réduits : pas de trajet, le tableau change d’un coup', async () => {
    const { stage, screen, shown, play } = setup(true);
    stage.attach(screen);
    stage.setActive(true);
    stage.write('a');
    stage.write('b');
    stage.fetch('treadmill', 'shoes', Promise.resolve(true));
    await play(0.5);
    expect(shown.frames.every((f) => f.speed === 0)).toBe(true);
    expect(shown.frames.at(-1)!.board).toEqual({ key: 'b', reveal: 1 });
    await expect(stage.depart('bike')).resolves.toBeUndefined();
  });

  it('un objet touché : il y va ; on le laisse : il revient', async () => {
    const { stage, screen, shown, play } = setup();
    stage.attach(screen);
    stage.setActive(true);
    stage.visit('poster');
    await play(6);
    expect(shown.frames.at(-1)!.atHome).toBe(false);
    stage.leave();
    await play(6);
    expect(shown.frames.at(-1)!.atHome).toBe(true);
  });

  it('mouvements réduits : un objet touché ne le fait pas bouger', async () => {
    const { stage, screen, shown, play } = setup(true);
    stage.attach(screen);
    stage.setActive(true);
    stage.visit('poster');
    await play(2);
    expect(shown.frames.every((f) => f.atHome)).toBe(true);
  });

  it('« Rouler » sans scène : rien à attendre', async () => {
    const { stage } = setup();
    expect(stage.animated).toBe(false);
    await expect(stage.depart('bike')).resolves.toBeUndefined();
    await expect(stage.go()).resolves.toBeUndefined();
  });

  it('un appareil trop lent (2 images par seconde) : il cesse d’animer, le trajet se finit d’un coup', async () => {
    const { stage, screen, shown, play } = setup();
    stage.attach(screen);
    stage.setActive(true);
    let done = false;
    stage.write('a');
    stage.write('b'); // il part écrire : un long trajet
    await play(4, 2);
    expect(shown.frames.at(-1)!.board).toEqual({ key: 'b', reveal: 1 });
    expect(shown.frames.at(-1)!.busy).toBe(false);
    void stage.depart('bike').then(() => (done = true));
    await play(0.1);
    expect(done).toBe(true); // plus de trajet animé
  });

  it('revenu à l’accueil après un départ sorti : le garage est de nouveau rangé, un second départ repart', async () => {
    const { stage, screen, shown, play } = setup();
    stage.attach(screen);
    stage.setActive(true);
    void stage.depart('bike');
    await play(12);
    void stage.go();
    await play(5);
    stage.setActive(false);
    stage.setActive(true);
    await play(0.1);
    expect(shown.frames.at(-1)).toMatchObject({ exitDoor: false, bike: { on: 'trainer' } });
    let ready = false;
    void stage.depart('bike').then(() => (ready = true));
    await play(12);
    expect(ready).toBe(true);
  });

  it('depart se tient quand il attend, go quand il est sorti', async () => {
    const { stage, screen, shown, play } = setup();
    stage.attach(screen);
    stage.setActive(true);
    expect(stage.animated).toBe(true);
    let ready = false;
    let gone = false;
    void stage.depart('bike').then(() => (ready = true));
    await play(0.5);
    expect(ready).toBe(false);
    await play(12);
    expect(ready).toBe(true);
    expect(shown.frames.at(-1)).toMatchObject({ act: 'wait', busy: false });
    void stage.go().then(() => (gone = true));
    await play(0.5);
    expect(gone).toBe(false);
    await play(8);
    expect(gone).toBe(true);
    expect(shown.frames.flatMap((f) => f.events).filter((e) => e.kind === 'gone')).toHaveLength(1);
  });

  it('Annuler pendant le départ : il retourne au mur, le vélo est revenu', async () => {
    const { stage, screen, shown, play } = setup();
    stage.attach(screen);
    stage.setActive(true);
    void stage.depart('bike');
    await play(3);
    stage.cancelDepart();
    await play(10);
    expect(shown.frames.at(-1)).toMatchObject({ atHome: true, bike: { on: 'trainer' }, exitDoor: false, busy: false });
  });

  it('sans animation, depart et go se tiennent aussitôt', async () => {
    const reduced = setup(true);
    reduced.stage.attach(reduced.screen);
    reduced.stage.setActive(true);
    expect(reduced.stage.animated).toBe(false);
    await expect(reduced.stage.depart('bike')).resolves.toBeUndefined();
    await expect(reduced.stage.go()).resolves.toBeUndefined();
    const bare = setup();
    expect(bare.stage.animated).toBe(false);
    await expect(bare.stage.depart('run')).resolves.toBeUndefined();
    await expect(bare.stage.go()).resolves.toBeUndefined();
  });

  it('un appareil trop lent : le départ se joue d’un coup, les événements arrivent', async () => {
    const { stage, screen, play } = setup();
    stage.attach(screen);
    stage.setActive(true);
    let ready = false;
    let gone = false;
    void stage.depart('bike').then(() => (ready = true));
    await play(6, 2); // images trop lentes : on cesse d'animer, le trajet se finit d'un coup
    expect(stage.animated).toBe(false);
    expect(ready).toBe(true);
    void stage.go().then(() => (gone = true)); // plus animé : aussitôt
    await play(1, 2);
    expect(gone).toBe(true);
  });

  it('sleep tient les promesses du départ', async () => {
    const { stage, screen, play } = setup();
    stage.attach(screen);
    stage.setActive(true);
    let ready = false;
    void stage.depart('bike').then(() => (ready = true));
    await play(0.2);
    expect(ready).toBe(false);
    stage.setActive(false);
    await Promise.resolve();
    expect(ready).toBe(true);

    stage.setActive(true);
    void stage.depart('run');
    await play(10);
    let gone = false;
    void stage.go().then(() => (gone = true));
    stage.setActive(false);
    await Promise.resolve();
    expect(gone).toBe(true);
  });

  it('scène libérée : plus une image ; une nouvelle scène reprend avec ce qui est installé', async () => {
    const { stage, screen, shown, play, idle } = setup(false, 3000);
    stage.attach(screen);
    stage.setActive(true);
    stage.setOwned(owned({ trainer: true }));
    await play(1);
    stage.detach();
    expect(idle()).toBe(true);
    const frames = shown.frames.length;
    await play(5);
    expect(shown.frames).toHaveLength(frames);
    await expect(stage.depart('bike')).resolves.toBeUndefined();
    stage.attach(screen);
    await play(1);
    expect(shown.frames.length).toBeGreaterThan(frames);
    expect(shown.items.at(-1)).toEqual(owned({ trainer: true }));
  });
});

describe('GarageStage : le vestiaire', () => {
  it('dessine en continu tant qu’il pose au vestiaire', async () => {
    const { stage, screen, shown, play, idle } = setup();
    stage.attach(screen);
    stage.setActive(true);
    stage.dress();
    await play(10);
    const before = shown.frames.length;
    expect(shown.frames.at(-1)?.act).toBe('model');
    await play(1);
    expect(shown.frames.length - before).toBeGreaterThanOrEqual(59);
    expect(idle()).toBe(false);
  });

  it('cesse de dessiner après leave, une fois revenu au mur', async () => {
    const { stage, screen, shown, play, idle } = setup();
    stage.attach(screen);
    stage.setActive(true);
    stage.dress();
    await play(10);
    stage.leave();
    await play(10);
    expect(shown.frames.at(-1)?.atHome).toBe(true);
    expect(idle()).toBe(true);
  });

  it('mouvements réduits : posé au milieu d’un coup, sans images en continu', async () => {
    const { stage, screen, shown, play, idle } = setup(true);
    stage.attach(screen);
    stage.setActive(true);
    await play(0.1);
    stage.dress();
    await play(1);
    expect(shown.frames.at(-1)).toMatchObject({ x: SPOTS.dressing.x, z: SPOTS.dressing.z, act: 'model' });
    expect(idle()).toBe(true);
  });
});
