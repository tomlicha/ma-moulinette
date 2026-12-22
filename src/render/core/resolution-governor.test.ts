import { describe, expect, it } from 'vitest';
import { ResolutionGovernor, type GovernorOptions } from './resolution-governor';

/** Alimente le régulateur d'images de `ms` chacune pendant `seconds`, et renvoie les changements (instant, densité). */
function run(g: ResolutionGovernor, state: { now: number }, ms: number, seconds: number): Array<[number, number]> {
  const changes: Array<[number, number]> = [];
  const end = state.now + seconds * 1000;
  while (state.now < end) {
    state.now += ms;
    const r = g.frame(ms, state.now);
    if (r !== undefined) changes.push([state.now, r]);
  }
  return changes;
}

/** Comme `run`, mais la durée d'une image suit la densité du moment : `msAtOne` à la densité 1 (un GPU qu'alourdissent les pixels). */
function runGpu(g: ResolutionGovernor, state: { now: number }, msAtOne: number, seconds: number): Array<[number, number]> {
  const changes: Array<[number, number]> = [];
  const end = state.now + seconds * 1000;
  while (state.now < end) {
    const ms = msAtOne * g.ratio;
    state.now += ms;
    const r = g.frame(ms, state.now);
    if (r !== undefined) changes.push([state.now, r]);
  }
  return changes;
}

const make = (o: Partial<GovernorOptions> = {}) => ({ g: new ResolutionGovernor({ max: 1.5, warmupFrames: 0, ...o }), t: { now: 0 } });

describe('ResolutionGovernor', () => {
  it('part de la densité de repos et ne bouge pas quand tout va bien', () => {
    const { g, t } = make();
    expect(g.ratio).toBe(1.5);
    expect(run(g, t, 16.7, 60)).toEqual([]);
    expect(g.ratio).toBe(1.5);
  });

  it('baisse d’un cran quand les images tardent (95e centile au-dessus de 40 ms)', () => {
    const { g, t } = make();
    const changes = run(g, t, 50, 5);
    expect(changes[0]![1]).toBe(1.25);
    expect(g.ratio).toBeLessThan(1.5);
  });

  it('un cran à la fois, avec un délai entre deux : pas de dégringolade d’un coup', () => {
    const { g, t } = make({ cooldownMs: 5000 });
    const changes = run(g, t, 50, 12);
    expect(changes.map(([, r]) => r)).toEqual([1.25, 1]);
    expect(changes[1]![0] - changes[0]![0]).toBeGreaterThanOrEqual(5000);
  });

  it('ne descend pas sous le plancher : un pixel par point, en deçà l’image devient floue', () => {
    const { g, t } = make({ cooldownMs: 1000 });
    runGpu(g, t, 80, 60);
    expect(g.ratio).toBe(1);
  });

  it('écran de densité 1 avec un plancher à 0,5 : un PC trop lent descend à 0,75 puis 0,5, et s\'y tient', () => {
    const { g, t } = make({ max: 1, min: 0.5 });
    const changes = runGpu(g, t, 90, 40);
    expect(changes.map(([, r]) => r)).toEqual([0.75, 0.5]);
    expect(g.ratio).toBe(0.5);
  });

  it('remonte quand le même PC redevient à l\'aise, mais pas avant la fin de l\'interdiction (30 secondes)', () => {
    const { g, t } = make({ max: 1, min: 0.5 });
    runGpu(g, t, 90, 40);
    expect(g.ratio).toBe(0.5);
    run(g, t, 12, 4);
    expect(g.ratio).toBe(0.5); // 0,75 vient d'échouer : interdit
    run(g, t, 12, 60);
    expect(g.ratio).toBe(1);
  });

  it('le plancher est borné par le plafond : une densité de repos de 0,5 reste à 0,5', () => {
    const { g, t } = make({ max: 0.5 });
    expect(run(g, t, 80, 30)).toEqual([]);
    expect(g.ratio).toBe(0.5);
  });

  it('juge le 95e centile, pas la moyenne : des à-coups répétés suffisent', () => {
    const { g, t } = make();
    const changes: Array<[number, number]> = [];
    // 1 image sur 10 dure 80 ms (10 % au-dessus de 40 ms), les autres 12 ms : moyenne 19 ms, mais p95 = 80 ms.
    for (let i = 0; i < 600 && !changes.length; i++) {
      const ms = i % 10 === 0 ? 80 : 12;
      t.now += ms;
      const r = g.frame(ms, t.now);
      if (r !== undefined) changes.push([t.now, r]);
    }
    expect(changes).toHaveLength(1);
  });

  it('une image isolée très lente ne baisse rien', () => {
    const { g, t } = make();
    run(g, t, 16.7, 5);
    t.now += 200;
    expect(g.frame(200, t.now)).toBeUndefined();
    expect(run(g, t, 16.7, 5)).toEqual([]);
  });

  it('remonte après une longue période à l’aise', () => {
    const { g, t } = make({ calmMs: 20_000, banMs: 300_000, cooldownMs: 5000 });
    run(g, t, 50, 5); // baisse à 1,25
    expect(g.ratio).toBe(1.25);
    expect(run(g, t, 12, 15)).toEqual([]); // pas encore 20 s à l'aise
    // La densité de repos est interdite un moment : on ne remonte pas au-dessus de 1,25 avant la fin de l'interdiction.
    expect(run(g, t, 12, 60)).toEqual([]);
    expect(g.ratio).toBe(1.25);
  });

  it('remonte une fois l’interdiction levée', () => {
    const { g, t } = make({ calmMs: 10_000, cooldownMs: 2000, banMs: 30_000 });
    run(g, t, 50, 5);
    expect(g.ratio).toBe(1.25);
    const changes = run(g, t, 12, 120);
    expect(changes.map(([, r]) => r)).toEqual([1.5]);
    expect(changes[0]![0]).toBeGreaterThan(30_000);
  });

  it('ne remonte pas au-dessus du plafond', () => {
    const { g, t } = make({ calmMs: 1000, cooldownMs: 1000, banMs: 1000 });
    run(g, t, 50, 3);
    run(g, t, 12, 120);
    expect(g.ratio).toBe(1.5);
  });

  it('entre « lent » et « à l’aise », rien ne bouge et l’attente de remontée repart de zéro', () => {
    const { g, t } = make({ calmMs: 10_000, banMs: 1000, cooldownMs: 1000 });
    while (g.frame(50, (t.now += 50)) === undefined); // jusqu'à la première baisse
    const lowered = g.ratio;
    expect(lowered).toBe(1.25);
    expect(run(g, t, 37, 40)).toEqual([]); // 27 images/s : ni lent ni à l'aise
    expect(g.ratio).toBe(lowered);
  });

  it('une pause (onglet masqué) vide la fenêtre au lieu de compter pour une image lente', () => {
    const { g, t } = make();
    run(g, t, 16.7, 2);
    t.now += 5000;
    expect(g.frame(5000, t.now)).toBeUndefined();
    expect(run(g, t, 16.7, 5)).toEqual([]);
  });

  it('reset() oublie les durées d’avant', () => {
    const { g, t } = make();
    run(g, t, 50, 1.5);
    g.reset();
    expect(run(g, t, 16.7, 10)).toEqual([]);
    expect(g.ratio).toBe(1.5);
  });

  it('ignore les premières images (compilation des shaders, caches froids) au départ et à chaque reprise', () => {
    const { g, t } = make({ warmupFrames: 60 });
    // 60 images très lentes au départ, puis tout va bien : rien ne baisse.
    run(g, t, 300, 18);
    expect(g.ratio).toBe(1.5);
    expect(run(g, t, 16.7, 10)).toEqual([]);
    // Même chose après une reprise.
    g.reset();
    run(g, t, 300, 18);
    expect(g.ratio).toBe(1.5);
  });

  it('ignore une durée nulle, négative ou illisible', () => {
    const { g } = make();
    expect(g.frame(0, 1)).toBeUndefined();
    expect(g.frame(-5, 2)).toBeUndefined();
    expect(g.frame(Number.NaN, 3)).toBeUndefined();
  });
});

describe('ResolutionGovernor à la cadence régulière (30 images par seconde)', () => {
  // La vue n'interroge le régulateur qu'à 30 images par seconde (`FrameCadence`) : aucune image n'y dure moins de 33 ms.
  it('remonte à la pleine résolution quand chaque image arrive à l’heure, après un départ difficile', () => {
    const { g, t } = make({ max: 1, min: 0.5 });
    run(g, t, 66.7, 15); // départ du GP de Montréal, relevé du 18 décembre 2026 : deux crans perdus
    expect(g.ratio).toBe(0.5);
    run(g, t, 33.4, 90); // le reste de la sortie : 33,3 ms au 50e comme au 95e centile
    expect(g.ratio).toBe(1);
  });
});

describe('ResolutionGovernor.startAt', () => {
  it('repart d’une densité donnée (après le départ du garage), bornée, sans dépasser le maximum', () => {
    const g = new ResolutionGovernor({ max: 2 });
    g.startAt(1);
    expect(g.ratio).toBe(1);
    g.startAt(3);
    expect(g.ratio).toBe(2);
    g.startAt(0.2);
    expect(g.ratio).toBe(1);
  });
});

describe('ResolutionGovernor : un appareil qui ne tient pas une densité', () => {
  /** Un appareil où toute densité au-dessus de `limit` donne des images de 50 ms, et 15 ms en dessous. */
  function simulate(g: ResolutionGovernor, minutes: number, limit: number): Array<[number, number]> {
    const changes: Array<[number, number]> = [];
    let now = 0;
    while (now < minutes * 60_000) {
      const ms = g.ratio > limit ? 50 : 15;
      now += ms;
      const r = g.frame(ms, now);
      if (r !== undefined) changes.push([now, r]);
    }
    return changes;
  }

  it('ne retente pas toutes les 5 minutes une densité qu’il a déjà dû abandonner : l’interdiction s’allonge à chaque échec', () => {
    const g = new ResolutionGovernor({ max: 1.5, warmupFrames: 0 });
    const changes = simulate(g, 60, 1);
    // Chaque retour à une densité trop lourde coûte des images lentes et une réallocation des tampons.
    const lowerings = changes.filter(([, r], i) => i > 0 && r < changes[i - 1]![1]).length;
    expect(lowerings).toBeLessThanOrEqual(9);
  });

  it('retente tout de même, plus tard : la machine peut avoir refroidi', () => {
    const g = new ResolutionGovernor({ max: 1.5, warmupFrames: 0 });
    const changes = simulate(g, 60, 1);
    const raises = changes.filter(([, r], i) => i > 0 && r > changes[i - 1]![1]);
    expect(raises.length).toBeGreaterThan(0);
    const gaps = raises.slice(1).map(([t], i) => t - raises[i]![0]);
    expect(Math.max(...gaps)).toBeGreaterThan(10 * 60_000);
  });
});

describe('ResolutionGovernor : la mémoire d’une sortie à l’autre', () => {
  const sim = (g: ResolutionGovernor, t: { now: number }, ms: number, seconds: number) => {
    const changes: Array<[number, number]> = [];
    const end = t.now + seconds * 1000;
    while (t.now < end) {
      t.now += ms;
      const r = g.frame(ms, t.now);
      if (r !== undefined) changes.push([t.now, r]);
    }
    return changes;
  };
  const opts = { max: 2, warmupFrames: 0, calmMs: 10_000, cooldownMs: 2000 };

  it('remonte d’un seul saut vers la densité qui a déjà tenu, pas par quatre paliers', () => {
    const g = new ResolutionGovernor({ ...opts, memory: { max: 2, held: 2, fails: [] } });
    g.startAt(1);
    const changes = sim(g, { now: 0 }, 12, 40);
    expect(changes.map(([, r]) => r)).toEqual([2]);
  });

  it('sans mémoire, remonte par paliers comme avant', () => {
    const g = new ResolutionGovernor({ ...opts });
    g.startAt(1);
    expect(sim(g, { now: 0 }, 12, 60).map(([, r]) => r)).toEqual([1.25, 1.5, 1.75, 2]);
  });

  it('retient la densité qui a tenu, et l’oublie quand elle échoue', () => {
    const saved: Array<{ held: number }> = [];
    const g = new ResolutionGovernor({ ...opts, remember: (m) => saved.push(m) });
    const t = { now: 0 };
    sim(g, t, 12, 15); // à 2, calme depuis plus de 10 s
    expect(saved.at(-1)!.held).toBe(2);
    sim(g, t, 50, 5); // trop lourd : baisse à 1,75
    expect(saved.at(-1)!.held).toBe(1.75);
  });

  it('garde une interdiction d’une sortie à l’autre : un nouvel appareil ne retente pas tout de suite la densité trop lourde', () => {
    let memory: Parameters<NonNullable<ConstructorParameters<typeof ResolutionGovernor>[0]['remember']>>[0] | undefined;
    const first = new ResolutionGovernor({ ...opts, banMs: 300_000, remember: (m) => (memory = m) });
    const t = { now: 0 };
    sim(first, t, 50, 5); // 2 → 1,75 : 2 est interdit 5 minutes
    expect(memory!.fails[0]).toMatchObject({ level: 2, count: 1 });

    // Une minute plus tard, nouvelle sortie : même appareil, même mémoire (horloge murale = horloge de la simulation + 60 s).
    const second = new ResolutionGovernor({ ...opts, banMs: 300_000, memory, epochOffsetMs: 60_000 - t.now });
    second.startAt(1);
    const u = { now: 0 };
    expect(sim(second, u, 12, 200).map(([, r]) => r).every((r) => r < 2)).toBe(true);
    expect(second.ratio).toBe(1.75);
  });

  it('ignore une mémoire faite pour un autre écran (densité maximale différente)', () => {
    const g = new ResolutionGovernor({ ...opts, memory: { max: 1.5, held: 1.5, fails: [{ level: 2, count: 3, until: 9e15 }] } });
    g.startAt(1);
    expect(sim(g, { now: 0 }, 12, 60).map(([, r]) => r)).toEqual([1.25, 1.5, 1.75, 2]);
  });

  it('une densité en échec reste interdite de plus en plus longtemps, même d’une sortie à l’autre', () => {
    let memory: Parameters<NonNullable<ConstructorParameters<typeof ResolutionGovernor>[0]['remember']>>[0] | undefined;
    const g = new ResolutionGovernor({ max: 1.5, warmupFrames: 0, remember: (m) => (memory = m) });
    const t = { now: 0 };
    for (let i = 0; i < 3; i++) {
      sim(g, t, 50, 6);
      g.startAt(1.5); // la même densité échoue de nouveau
    }
    expect(memory!.fails.find((f) => f.level === 1.5)!.count).toBe(3);
  });
});

describe('ResolutionGovernor : le départ', () => {
  it('part de la densité qui a tenu, pas du maximum', () => {
    expect(new ResolutionGovernor({ max: 2, memory: { max: 2, held: 1.25, fails: [] } }).ratio).toBe(1.25);
  });

  it('part du maximum sans mémoire, ou avec la mémoire d’un autre écran', () => {
    expect(new ResolutionGovernor({ max: 2 }).ratio).toBe(2);
    expect(new ResolutionGovernor({ max: 2, memory: { max: 1.5, held: 1, fails: [] } }).ratio).toBe(2);
  });

  it('sans densité prouvée, part du maximum permis par les interdictions en cours', () => {
    const until = Date.now() + 60_000;
    expect(new ResolutionGovernor({ max: 2, memory: { max: 2, held: 0, fails: [{ level: 1.5, count: 1, until }] } }).ratio).toBe(1.25);
  });

  it('ne part pas d’une densité encore interdite', () => {
    const until = Date.now() + 60_000;
    expect(new ResolutionGovernor({ max: 2, memory: { max: 2, held: 2, fails: [{ level: 1.75, count: 1, until }] } }).ratio).toBe(1.5);
  });
});

describe('ResolutionGovernor à 60 images par seconde (la netteté remonte aussi)', () => {
  it('remonte à la pleine netteté après le départ du garage', () => {
    const g = new ResolutionGovernor({ max: 2 });
    g.startAt(1);
    const t = { now: 0 };
    for (let i = 0; i < 60 * 300; i++) g.frame(16.7, (t.now += 16.7), false);
    expect(g.ratio).toBe(2);
  });

  it('ne baisse pas : à 60, c’est la cadence qui cède d’abord', () => {
    const { g, t } = make();
    for (let i = 0; i < 400; i++) expect(g.frame(50, (t.now += 50), false)).toBeUndefined();
    expect(g.ratio).toBe(1.5);
  });
});

describe('ResolutionGovernor : le lancement de la sortie', () => {
  const launch = { max: 1, min: 0.5, graceMs: 30_000 };

  it('une baisse pendant le lancement n’est pas un échec : la pleine netteté revient sans attendre', () => {
    let memory: unknown;
    const { g, t } = make({ ...launch, remember: (m) => (memory = m) });
    run(g, t, 66.7, 15);
    expect(g.ratio).toBe(0.5);
    run(g, t, 33.4, 90);
    expect(g.ratio).toBe(1);
    expect(memory).toMatchObject({ fails: [] });
  });

  it('après le lancement, une baisse reste retenue un moment', () => {
    const { g, t } = make(launch);
    run(g, t, 33.4, 40);
    runGpu(g, t, 66.7, 15);
    run(g, t, 33.4, 15);
    expect(g.ratio).toBe(0.5);
  });

  it('un nouveau départ (startAt) ouvre un nouveau lancement', () => {
    const { g, t } = make(launch);
    run(g, t, 33.4, 40);
    g.startAt(1);
    run(g, t, 66.7, 15);
    run(g, t, 33.4, 90);
    expect(g.ratio).toBe(1);
  });
});

describe('ResolutionGovernor : une netteté qui a bien tenu', () => {
  it('efface ses échecs : la fois suivante, l’interdiction repart de 30 secondes', () => {
    let memory: Parameters<NonNullable<GovernorOptions['remember']>>[0] | undefined;
    const { g, t } = make({ max: 1.5, remember: (m) => (memory = m) });
    run(g, t, 50, 5); // 1,5 échoue une fois
    expect(memory!.fails).toHaveLength(1);
    run(g, t, 16.7, 600); // l'interdiction expire, 1,5 revient et tient plus de deux minutes
    expect(g.ratio).toBe(1.5);
    expect(memory!.fails).toEqual([]);
  });
});

describe('ResolutionGovernor : la netteté revient dès que 30 images par seconde sont tenues', () => {
  const ride = { max: 1, min: 0.5, graceMs: 30_000 };
  /** Instants des remontées, en secondes après le retour à 30 images par seconde. */
  const raises = (g: ResolutionGovernor, t: { now: number }) => {
    const from = t.now;
    return run(g, t, 33.4, 90).map(([at, r]) => [(at - from) / 1000, r]);
  };

  it('après un lancement saccadé, commence à revenir en moins de 10 secondes, sans attendre un arrêt', () => {
    const { g, t } = make(ride);
    run(g, t, 66.7, 15);
    const [first] = raises(g, t);
    expect(first![0]).toBeLessThan(10);
    expect(first![1]).toBe(1);
  });

  it('après une baisse en pleine route, commence à revenir au bout de 30 secondes environ', () => {
    const { g, t } = make(ride);
    run(g, t, 33.4, 40);
    runGpu(g, t, 66.7, 15);
    const [first] = raises(g, t);
    expect(first![0]).toBeGreaterThan(15);
    expect(first![0]).toBeLessThan(40);
  });
});

describe('ResolutionGovernor : un appareil limité par le processeur, pas par les pixels', () => {
  /** `ms(ratio)` donne la durée d'une image à cette densité ; renvoie les changements (instant, densité). */
  function simulate(g: ResolutionGovernor, minutes: number, ms: (ratio: number) => number): Array<[number, number]> {
    const changes: Array<[number, number]> = [];
    let now = 0;
    while (now < minutes * 60_000) {
      const dt = ms(g.ratio);
      now += dt;
      const r = g.frame(dt, now);
      if (r !== undefined) changes.push([now, r]);
    }
    return changes;
  }

  it('si baisser la densité ne change rien aux durées, elle revient et ne rebaisse plus (relevé Pixel 9 : 15 changements en 10 minutes)', () => {
    const g = new ResolutionGovernor({ max: 1.5, warmupFrames: 0 });
    const changes = simulate(g, 10, () => 50);
    expect(changes.map(([, r]) => r)).toEqual([1.25, 1, 1.5]);
    expect(g.ratio).toBe(1.5);
  });

  it('ne retient pas cette baisse inutile comme un échec de la densité : rien à interdire ni à mémoriser', () => {
    let memory: { fails: unknown[] } | undefined;
    const g = new ResolutionGovernor({ max: 1.5, warmupFrames: 0, remember: (m) => (memory = m) });
    simulate(g, 10, () => 50);
    expect(memory?.fails).toEqual([]);
  });

  it('dit que baisser ne peut plus aider (pour retirer les ombres, qui pèsent sur le processeur)', () => {
    const g = new ResolutionGovernor({ max: 1.5, warmupFrames: 0 });
    expect(g.limited).toBe(false);
    simulate(g, 10, () => 50);
    expect(g.limited).toBe(true);
  });

  it('un nouveau départ (startAt) retente : la machine peut avoir changé', () => {
    const g = new ResolutionGovernor({ max: 1.5, warmupFrames: 0 });
    simulate(g, 5, () => 50);
    g.startAt(1.5);
    expect(g.limited).toBe(false);
  });

  it('une densité plus basse qui aide vraiment (le processeur n\'est pas seul en cause) reste', () => {
    const g = new ResolutionGovernor({ max: 1.5, min: 0.5, warmupFrames: 0 });
    // Le coût suit les pixels : 66 ms à 1,5, 55 à 1,25, 44 à 1, 33 à 0,75.
    const changes = simulate(g, 0.5, (r) => r * 44);
    expect(changes.map(([, r]) => r)).toEqual([1.25, 1, 0.75]);
    expect(g.limited).toBe(false);
  });

  it('un palier qui ne change rien en chemin, mais dont la suite aide, n\'est pas un échec (appareil à seuil)', () => {
    const g = new ResolutionGovernor({ max: 1.5, warmupFrames: 0 });
    simulate(g, 5, (r) => (r > 1 ? 50 : 15));
    expect(g.ratio).toBe(1);
    expect(g.limited).toBe(true); // au plancher
  });

  it('pendant le lancement, des images lentes à toute densité ne disent rien du processeur', () => {
    const g = new ResolutionGovernor({ max: 1.5, warmupFrames: 0, graceMs: 30_000 });
    simulate(g, 0.4, () => 50); // 24 s de lancement
    expect(g.limited).toBe(false);
    expect(g.ratio).toBe(1); // la baisse du lancement tient, comme avant
  });

  it('au plancher pendant le lancement, les ombres ne sont pas à retirer : pas « limité »', () => {
    const g = new ResolutionGovernor({ max: 1.5, warmupFrames: 0, graceMs: 30_000 });
    simulate(g, 0.4, () => 50);
    expect(g.atFloor).toBe(true);
    expect(g.limited).toBe(false);
  });

  it('un appareil sain n\'est jamais « limité »', () => {
    const g = new ResolutionGovernor({ max: 1.5, warmupFrames: 0 });
    simulate(g, 2, () => 20);
    expect(g.limited).toBe(false);
  });
});
