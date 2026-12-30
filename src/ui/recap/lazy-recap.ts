import type { setupRecap } from './recap';

type Recap = ReturnType<typeof setupRecap>;

const whenIdle = (run: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(run) : setTimeout(run, 1500));

/**
 * Le récapitulatif chargé à la demande : il ne sert qu'à la fin d'une sortie, son code et sa feuille de style ne pèsent
 * pas sur le lancement (budget : tools/ci/bundle-budget.mjs). Il est chargé dès que le navigateur est au repos, pour
 * être là avant la fin de la sortie. Ce qu'on lui demande avant son arrivée est rejoué dans l'ordre.
 */
export function lazyRecap(load: () => Promise<Recap>, idle: (run: () => void) => unknown = whenIdle): Recap {
  let view: Recap | undefined;
  let loading: Promise<Recap> | undefined;
  /** Demandé et pas refermé depuis, pendant que son code arrive encore. */
  let wanted = false;
  const get = () =>
    (loading ??= load().then(
      (recap) => (view = recap),
      (error) => {
        loading = undefined; // la prochaine demande retente
        throw error;
      },
    ));
  const ask = (act: (recap: Recap) => void) => (view ? act(view) : void get().then(act));
  /** Refermer ne charge rien : sans demande d'ouverture, il n'y a rien à refermer. */
  const shut = (how: 'close' | 'withdraw' | 'dismissByPedaling') => () => {
    if (view || wanted) ask((recap) => recap[how]());
    wanted = false;
  };
  idle(() => void get());
  return {
    get open() {
      return view?.open ?? wanted;
    },
    show: (content) => {
      wanted = true;
      ask((recap) => recap.show(content));
    },
    showProgress: (startMs, render) => ask((recap) => recap.showProgress(startMs, render)),
    showPlanReturn: (state) => ask((recap) => recap.showPlanReturn(state)),
    showArchive: (state) => ask((recap) => recap.showArchive(state)),
    close: shut('close'),
    withdraw: shut('withdraw'),
    dismissByPedaling: shut('dismissByPedaling'),
  };
}
