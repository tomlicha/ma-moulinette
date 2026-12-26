/**
 * La compilation des programmes d'une scène (`compileAsync`) crée les pipelines un par un : elle attend chacun avant de
 * construire le shader du suivant. Or le GPU compile en parallèle sur plusieurs fils, et la page n'a rien à faire pendant
 * qu'il compile. Sur Chrome à froid (premier lancement, ou après une mise à jour qui change un shader), 73 pipelines
 * attendus à la file coûtaient 8 s, pendant lesquelles le processeur de la page restait inactif. Quand les shaders sont déjà en cache, la page est limitée par la construction du WGSL en JavaScript : il n'y a presque plus rien à gagner (voir docs/performance.md).
 *
 * `compileOverlapped` laisse `compileAsync` faire son travail (construire le WGSL de chaque objet, tranche par tranche)
 * mais ne lui fait plus attendre chaque pipeline : ils se créent pendant que le suivant se construit, au plus `limit` à la
 * fois, et l'appel ne rend la main qu'une fois tous prêts.
 *
 * Cela passe par une méthode privée de three.js (`renderer._pipelines.getForRender`, r186) : si elle n'existe plus, on
 * retombe sur `compileAsync` seul, comme avant.
 */

type Settled = Promise<unknown>;
interface Pipelines {
  getForRender?: (renderObject: unknown, promises?: Settled[] | null) => unknown;
}

/** Combien de pipelines se créent en même temps au plus. */
export const PIPELINES_IN_FLIGHT = 8;

const active = new WeakSet<object>();

/** Exécute `compile` (un `compileAsync`) avec des pipelines qui se créent en recouvrement. */
export async function compileOverlapped<T>(renderer: object, compile: () => Promise<T>, limit = PIPELINES_IN_FLIGHT): Promise<T> {
  const pipelines = (renderer as { _pipelines?: Pipelines })._pipelines;
  const original = pipelines?.getForRender;
  // Un second appel pendant le premier (ou une méthode absente) : le compte reste celui d'un seul.
  if (!pipelines || typeof original !== 'function' || active.has(pipelines)) return compile();
  active.add(pipelines);
  const ownMethod = Object.prototype.hasOwnProperty.call(pipelines, 'getForRender');
  const pending = new Set<Settled>();
  let waiting: (() => void)[] = [];
  const release = () => {
    if (pending.size >= limit) return;
    const go = waiting;
    waiting = [];
    for (const resolve of go) resolve();
  };
  pipelines.getForRender = function (this: Pipelines, renderObject, promises) {
    // Hors de `compileAsync` (un vrai rendu) : rien ne change.
    if (!promises) return original.call(this, renderObject, promises);
    const created: Settled[] = [];
    const result = original.call(this, renderObject, created);
    for (const p of created) {
      const done: Settled = p.then(
        () => undefined,
        () => undefined,
      );
      pending.add(done);
      void done.then(() => {
        pending.delete(done);
        release();
      });
    }
    // Au-delà de la limite, `compileAsync` attend qu'une place se libère avant de construire le shader suivant.
    if (created.length && pending.size >= limit) promises.push(new Promise<void>((resolve) => waiting.push(resolve)));
    return result;
  };
  try {
    return await compile();
  } finally {
    // Retour à la méthode d'origine : celle du prototype (three.js), ou la sienne si l'objet la portait.
    if (ownMethod) pipelines.getForRender = original;
    else delete pipelines.getForRender;
    active.delete(pipelines);
    await Promise.all(pending);
  }
}
