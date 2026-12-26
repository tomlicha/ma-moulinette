import { describe, expect, it } from 'vitest';
import { compileOverlapped } from './pipeline-compiler';

/** Un faux moteur : chaque objet crée un pipeline qui se termine à la demande, comme `Pipelines.getForRender`. */
function fakeRenderer() {
  const finishers: (() => void)[] = [];
  let inFlight = 0;
  let peak = 0;
  const pipelines = {
    getForRender(_object: unknown, promises?: Promise<unknown>[] | null) {
      const p = new Promise<void>((resolve) => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        finishers.push(() => {
          inFlight--;
          resolve();
        });
      });
      promises?.push(p);
      return 'pipeline';
    },
  };
  return { renderer: { _pipelines: pipelines }, pipelines, finishers, peak: () => peak };
}

/** Ce que fait `compileAsync` : pour chaque objet, construire le shader (rendre la main), créer le pipeline, attendre. */
async function compileLike(pipelines: { getForRender(o: unknown, p: Promise<unknown>[]): unknown }, objects: number): Promise<void> {
  for (let i = 0; i < objects; i++) {
    await Promise.resolve();
    const created: Promise<unknown>[] = [];
    pipelines.getForRender(i, created);
    await Promise.all(created);
  }
}

describe('compileOverlapped', () => {
  it('ne fait plus attendre chaque pipeline : plusieurs se créent ensemble, au plus la limite', async () => {
    const fake = fakeRenderer();
    let done = false;
    const run = compileOverlapped(fake.renderer, () => compileLike(fake.pipelines, 10), 3).then(() => (done = true));
    // Sans recouvrement, un seul pipeline serait demandé tant que le premier n'est pas fini.
    await new Promise((r) => setTimeout(r, 10));
    expect(fake.finishers.length).toBe(3);
    expect(done).toBe(false);
    // On les finit au fur et à mesure : la file avance sans jamais dépasser trois à la fois.
    while (!done) {
      fake.finishers.splice(0).forEach((finish) => finish());
      await new Promise((r) => setTimeout(r, 5));
    }
    await run;
    expect(fake.peak()).toBe(3);
  });

  it('ne rend la main qu\'une fois tous les pipelines prêts', async () => {
    const fake = fakeRenderer();
    let done = false;
    const run = compileOverlapped(fake.renderer, () => compileLike(fake.pipelines, 2), 8).then(() => (done = true));
    await new Promise((r) => setTimeout(r, 10));
    expect(fake.finishers.length).toBe(2);
    expect(done).toBe(false);
    fake.finishers.forEach((finish) => finish());
    await run;
    expect(done).toBe(true);
  });

  it('rend sa méthode au moteur, et laisse passer un vrai rendu', async () => {
    const fake = fakeRenderer();
    const original = fake.pipelines.getForRender;
    await compileOverlapped(fake.renderer, async () => {
      expect(fake.pipelines.getForRender).not.toBe(original);
      // Hors `compileAsync`, un rendu appelle sans liste de promesses : le résultat passe tel quel.
      expect((fake.pipelines.getForRender as (o: unknown) => unknown)(0)).toBe('pipeline');
    });
    expect(fake.pipelines.getForRender).toBe(original);

    // Méthode du prototype, comme dans three.js : le retour la retrouve sans la copier sur l'objet.
    class Pipelines {
      getForRender() {
        return 'proto';
      }
    }
    const proto = new Pipelines();
    await compileOverlapped({ _pipelines: proto }, async () => {});
    expect(Object.prototype.hasOwnProperty.call(proto, 'getForRender')).toBe(false);
    expect(proto.getForRender()).toBe('proto');
  });

  it('retombe sur la compilation seule si le moteur n\'a pas la méthode attendue', async () => {
    let ran = false;
    await compileOverlapped({}, async () => {
      ran = true;
    });
    expect(ran).toBe(true);
  });
});
