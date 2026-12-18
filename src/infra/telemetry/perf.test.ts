import { describe, expect, it } from 'vitest';
import { parsePerfReport, PerfCollector, PERF_WINDOW_MS, type PerfSample } from './perf';

const sample = (o: Partial<PerfSample> = {}): PerfSample => ({
  backend: 'webgl2', fps: 30, frameP50Ms: 33, frameP95Ms: 36, frameMaxMs: 50, triangles: 1_234_567, drawCalls: 180, pixelRatio: 1.5, distanceM: 1000, course: 'col', quality: 'low', christmas: true, shadows: true, ...o,
});

/** Alimente le collecteur toutes les 500 ms ; renvoie ce qu'il a clos en route. */
function feed(c: PerfCollector, t: { now: number }, n: number, mk: (i: number) => PerfSample = () => sample()) {
  const closed = [];
  for (let i = 0; i < n; i++) {
    t.now += 500;
    const r = c.add(mk(i), t.now);
    if (r) closed.push(r);
  }
  return closed;
}

describe('PerfCollector', () => {
  it('ignore les 10 premières secondes (compilation des shaders), puis résume', () => {
    const c = new PerfCollector();
    const t = { now: 0 };
    feed(c, t, 20, () => sample({ frameP95Ms: 900, frameMaxMs: 900 }));
    feed(c, t, 60);
    const s = c.flush()!;
    expect(s.samples).toBe(60);
    expect(s.frameP95WorstMs).toBe(36);
    expect(s.frameMaxMs).toBe(50);
    expect(s).toMatchObject({ course: 'col', quality: 'low', christmas: true, backend: 'webgl2', drawCalls: 180, triangles: 1_235_000 });
  });

  it('dit quand les ombres ont été retirées, jusqu’au récepteur', () => {
    const c = new PerfCollector();
    const t = { now: 0 };
    feed(c, t, 60);
    expect(c.flush()!.noShadows).toBeUndefined();
    feed(c, t, 60, (i) => sample({ shadows: i < 40 }));
    const perf = c.flush()!;
    expect(perf.noShadows).toBe(true);
    const report = { install: 'a', device: { dpr: 1, width: 1920, height: 1080 }, perf };
    expect(parsePerfReport(report)!.perf.noShadows).toBe(true);
    expect(parsePerfReport({ ...report, perf: { ...perf, noShadows: 'oui' } })!.perf.noShadows).toBeUndefined();
  });

  it('ne dit rien d’une fenêtre trop courte', () => {
    const c = new PerfCollector();
    feed(c, { now: 0 }, 20 + 29);
    expect(c.flush()).toBeUndefined();
  });

  it('compte la part d’échantillons lents, les changements de résolution et les pires endroits (à 100 m près, sans doublon)', () => {
    const c = new PerfCollector();
    feed(c, { now: 0 }, 20);
    const t = { now: 10_000 };
    feed(c, t, 40, (i) => sample({ fps: i < 10 ? 18 : 30, pixelRatio: i < 20 ? 1.5 : 1.25, frameP95Ms: i === 3 ? 90 : i === 4 ? 80 : i === 30 ? 70 : 36, distanceM: i === 3 ? 4049 : i === 4 ? 4040 : i === 30 ? 7000 : 100 }));
    const s = c.flush()!;
    expect(s.slowShare).toBe(0.25);
    expect(s.resolution).toEqual({ start: 1.5, min: 1.25, max: 1.5, end: 1.25, changes: 1 });
    expect(s.slowSpots).toEqual([{ m: 4000, p95: 90 }, { m: 7000, p95: 70 }, { m: 100, p95: 36 }]);
  });

  it('clôt la fenêtre quand le parcours change, et la suivante repart avec son propre échauffement', () => {
    const c = new PerfCollector();
    const t = { now: 0 };
    feed(c, t, 20 + 40);
    const closed = feed(c, t, 1, () => sample({ course: 'rive' }));
    expect(closed).toHaveLength(1);
    expect(closed[0]!.course).toBe('col');
    expect(feed(c, t, 10, () => sample({ course: 'rive' }))).toEqual([]);
    expect(c.flush()).toBeUndefined(); // 10 échantillons de rive, dont l'échauffement : trop court
  });

  it('clôt la fenêtre au bout de cinq minutes', () => {
    const c = new PerfCollector();
    const t = { now: 0 };
    const n = PERF_WINDOW_MS / 500 + 40;
    const closed = feed(c, t, n);
    expect(closed).toHaveLength(1);
    expect(closed[0]!.seconds).toBeGreaterThanOrEqual(290);
  });

  it('un trou (écran masqué) clôt la fenêtre au lieu de compter pour du temps roulé', () => {
    const c = new PerfCollector();
    const t = { now: 0 };
    feed(c, t, 20 + 40);
    t.now += 60_000;
    const closed = feed(c, t, 1);
    expect(closed).toHaveLength(1);
    expect(closed[0]!.samples).toBe(40);
  });
});

describe('parsePerfReport', () => {
  const c = new PerfCollector();
  const t = { now: 0 };
  feed(c, t, 70);
  const perf = c.flush()!;
  const good = { install: 'abc', userAgent: 'UA', device: { cores: 8, memoryGb: 8, dpr: 2, width: 915, height: 412 }, perf };

  it('accepte ce que le collecteur produit', () => {
    expect(parsePerfReport(JSON.parse(JSON.stringify(good)))).toEqual(good);
  });

  it('garde le GPU de la vue, coupé s\'il est trop long, et l\'accepte absent', () => {
    const c2 = new PerfCollector();
    const t2 = { now: 0 };
    feed(c2, t2, 70, () => sample({ gpu: 'intel gen-12lp' }));
    const withGpu = c2.flush()!;
    expect(withGpu.gpu).toBe('intel gen-12lp');
    expect(parsePerfReport({ ...good, perf: withGpu })!.perf.gpu).toBe('intel gen-12lp');
    expect(parsePerfReport({ ...good, perf: { ...withGpu, gpu: 'x'.repeat(500) } })!.perf.gpu).toHaveLength(120);
    expect(parsePerfReport({ ...good, perf: { ...withGpu, gpu: 42 } })!.perf).not.toHaveProperty('gpu');
    expect(perf).not.toHaveProperty('gpu');
  });

  it('retire les champs inconnus et coupe un userAgent trop long', () => {
    const r = parsePerfReport({ ...good, userAgent: 'x'.repeat(1000), mail: 'a@b.c' })!;
    expect(r.userAgent).toHaveLength(400);
    expect(r).not.toHaveProperty('mail');
  });

  it('refuse ce qui ne ressemble pas à un rapport', () => {
    const bad: unknown[] = [
      null, {}, { ...good, install: '' }, { ...good, device: undefined }, { ...good, perf: { ...perf, backend: 'vulkan' } },
      { ...good, perf: { ...perf, course: 'x'.repeat(100) } }, { ...good, perf: { ...perf, frameP95Ms: Number.NaN } },
      { ...good, perf: { ...perf, frameP95Ms: -1 } }, { ...good, perf: { ...perf, slowSpots: Array(9).fill({ m: 0, p95: 1 }) } },
      { ...good, perf: { ...perf, resolution: { start: 1 } } }, { ...good, device: { ...good.device, dpr: 'x' } },
    ];
    for (const b of bad) expect(parsePerfReport(b)).toBeUndefined();
  });
});

describe('la part du temps à 30 images par seconde', () => {
  it('est dite dans le résumé et relue par le serveur, absente si la vue est restée à 60', () => {
    const c = new PerfCollector();
    let now = 0;
    for (let i = 0; i < 100; i++) c.add(sample({ halved: false }), (now += 500));
    expect(c.flush()!.halvedShare).toBeUndefined();
    for (let i = 0; i < 100; i++) c.add(sample({ halved: i >= 60 }), (now += 500));
    const perf = c.flush()!;
    expect(perf.halvedShare).toBe(0.5); // 80 échantillons après l'échauffement, 40 à 30
    const report = { install: 'i', device: { dpr: 1, width: 100, height: 100 }, perf };
    expect(parsePerfReport(report)!.perf.halvedShare).toBe(0.5);
    expect(parsePerfReport({ ...report, perf: { ...perf, halvedShare: 'oui' } })!.perf.halvedShare).toBeUndefined();
  });
});
