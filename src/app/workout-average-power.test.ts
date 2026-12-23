import { describe, expect, it } from 'vitest';
import { TypedEmitter } from '../shared/util/typed-emitter';
import { WorkoutAveragePower } from './workout-average-power';

function setup() {
  const session = new TypedEmitter<{ started: [name: string]; stepped: [targetW: number | undefined, stepIndex: number] }>();
  let now = 0;
  let power = 0;
  const average = new WorkoutAveragePower(session as never, () => power, () => now);
  /** Un pas de séance `ms` après le précédent, à `w` watts. */
  const step = (w: number, ms = 250) => {
    now += ms;
    power = w;
    (session as unknown as { emit(e: string, ...a: unknown[]): void }).emit('stepped', 200, 0);
  };
  const start = () => (session as unknown as { emit(e: string, ...a: unknown[]): void }).emit('started', 'séance');
  return { average, step, start };
}

describe('puissance moyenne de la séance', () => {
  it('n’a pas de valeur avant le premier pas', () => {
    const { average, start } = setup();
    start();
    expect(average.averageW).toBeUndefined();
  });

  it('fait la moyenne de tous les pas, roue libre comprise', () => {
    const { average, step, start } = setup();
    start();
    for (const w of [300, 200, 0, 100]) step(w);
    expect(average.averageW).toBe(150);
  });

  it('pèse chaque mesure par sa durée (onglet caché : un pas par seconde)', () => {
    const { average, step, start } = setup();
    start();
    step(100);
    step(200, 750);
    expect(average.averageW).toBe(175);
  });

  it('ne compte pas la pause : le premier pas après elle vaut au plus une seconde', () => {
    const { average, step, start } = setup();
    start();
    for (let i = 0; i < 4; i++) step(100);
    step(300, 600_000);
    expect(average.averageW).toBe(200);
  });

  it('repart de zéro à la séance suivante', () => {
    const { average, step, start } = setup();
    start();
    step(400);
    start();
    step(100);
    expect(average.averageW).toBe(100);
  });
});
