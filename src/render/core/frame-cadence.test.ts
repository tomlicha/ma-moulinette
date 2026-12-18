import { describe, expect, it } from 'vitest';
import { FrameCadence } from './frame-cadence';

/**
 * Un écran qui appelle la vue toutes les `vsyncMs` ; `costMs` dit ce que coûte l'image d'un instant donné (une image
 * trop chère fait sauter des rafraîchissements). Rend les écarts entre les images montrées, à partir de `fromS`.
 */
function shown(cadence: FrameCadence, seconds: number, costMs: (atMs: number, i: number) => number, vsyncMs = 1000 / 60, fromS = 0, startMs = 0): number[] {
  const gaps: number[] = [];
  let now = startMs;
  let last: number | undefined;
  for (let i = 0; now < startMs + seconds * 1000; i++) {
    if (cadence.due(now)) {
      if (last !== undefined && now - startMs >= fromS * 1000) gaps.push(now - last);
      last = now;
      now += Math.max(1, Math.ceil(costMs(now, i) / vsyncMs - 1e-6)) * vsyncMs;
    } else now += vsyncMs;
  }
  return gaps;
}

/** Une image sur trois dépasse le rafraîchissement : 16,7 et 33,3 ms mêlés, ce que l'œil lit comme des à-coups. */
const uneven = (_: number, i: number) => (i % 3 === 0 ? 22 : 14);

describe('FrameCadence', () => {
  it('laisse toutes les images à une machine qui tient 60 par seconde', () => {
    const c = new FrameCadence();
    const gaps = shown(c, 30, () => 10);
    expect(c.halved).toBe(false);
    expect(Math.max(...gaps)).toBeLessThan(17);
  });

  it.each([1000 / 59, 1000 / 60, 1000 / 120, 1000 / 144])('quand les images s’étalent, les montre à intervalle régulier (écran à %d ms)', (vsync) => {
    const c = new FrameCadence();
    const gaps = shown(c, 30, uneven, vsync, 10);
    expect(c.halved).toBe(true);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1);
    expect(Math.min(...gaps)).toBeGreaterThan(25);
  });

  it('ne ralentit pas pour une image lente isolée', () => {
    const c = new FrameCadence();
    shown(c, 30, (_, i) => (i % 100 === 0 ? 90 : 10));
    expect(c.halved).toBe(false);
  });

  it('décide en quelques secondes', () => {
    const c = new FrameCadence();
    shown(c, 5, uneven);
    expect(c.halved).toBe(true);
  });

  it('ne compte pas une pause (onglet masqué) comme de la lenteur, et garde sa cadence à la reprise', () => {
    const c = new FrameCadence();
    for (let t = 0; t < 400; t++) c.due(t * 2000);
    expect(c.halved).toBe(false);
    shown(c, 15, uneven, 1000 / 60, 0, 900_000);
    c.reset();
    expect(c.halved).toBe(true);
  });
});

/** Joue des rafraîchissements de 16,7 ms et rend les passages à 60 : leur instant et leur durée, en secondes. */
function retries(c: FrameCadence, clock: { now: number }, seconds: number, costMs: (i: number) => number, paused = false) {
  const tries: Array<{ at: number; lasted: number }> = [];
  const vsync = 1000 / 60;
  const start = clock.now;
  let from: number | undefined;
  for (let i = 0; clock.now < start + seconds * 1000; i++) {
    const halved = c.halved;
    const drew = c.due(clock.now, paused);
    if (halved && !c.halved) from = clock.now;
    if (!halved && c.halved && from !== undefined) {
      tries.push({ at: (from - start) / 1000, lasted: (clock.now - from) / 1000 });
      from = undefined;
    }
    clock.now += drew ? Math.max(1, Math.ceil(costMs(i) / vsync - 1e-6)) * vsync : vsync;
  }
  if (from !== undefined) tries.push({ at: (from - start) / 1000, lasted: (clock.now - from) / 1000 });
  return tries;
}

const heavy = (i: number) => uneven(0, i);
const light = () => 10;

describe('FrameCadence : le retour à 60', () => {
  it('après un lancement lent, revient à 60 dès que la machine a de la marge', () => {
    const c = new FrameCadence();
    const clock = { now: 0 };
    retries(c, clock, 8, heavy);
    expect(c.halved).toBe(true);
    retries(c, clock, 70, light);
    expect(c.halved).toBe(false);
  });

  it('à l’arrêt du cycliste, réessaie sans attendre', () => {
    const c = new FrameCadence();
    const clock = { now: 0 };
    retries(c, clock, 8, heavy);
    retries(c, clock, 30, light, true);
    expect(c.halved).toBe(false);
  });

  it('une machine qui ne tient que 30 : essais très courts, de plus en plus espacés', () => {
    const c = new FrameCadence();
    const tries = retries(c, { now: 0 }, 900, heavy).slice(1);
    expect(c.halved).toBe(true);
    expect(tries.length).toBeGreaterThan(0);
    expect(tries.length).toBeLessThanOrEqual(5);
    expect(Math.max(...tries.map((t) => t.lasted))).toBeLessThan(1.5);
    const gaps = tries.slice(1).map((t, i) => t.at - tries[i]!.at);
    expect(gaps.at(-1)!).toBeGreaterThan(gaps[0]! * 1.5);
  });

  it('ne réessaie pas tant que même 30 images par seconde ne sont pas tenues', () => {
    const c = new FrameCadence();
    expect(retries(c, { now: 0 }, 300, () => 60)).toEqual([]);
    expect(c.halved).toBe(true);
  });

  it('un long moment tenu à 60 efface les essais ratés', () => {
    const c = new FrameCadence();
    const clock = { now: 0 };
    retries(c, clock, 40, light);
    retries(c, clock, 8, heavy); // après le lancement : un échec, qui compte
    retries(c, clock, 200, light); // retour à 60, puis tenu plus de deux minutes
    expect(c.halved).toBe(false);
    retries(c, clock, 8, heavy);
    retries(c, clock, 80, light);
    expect(c.halved).toBe(false);
  });
});
