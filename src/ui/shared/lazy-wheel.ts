import type { LogFn } from '../../shared/util/log';
import type { setupWheel } from './wheel-picker';

type Wheel = ReturnType<typeof setupWheel>;

/**
 * Les roulettes de chiffres (wheel-picker.ts) chargées à la demande : elles ne pèsent pas sur le lancement (budget :
 * tools/ci/bundle-budget.mjs). Demandées dès que le navigateur est au repos, l'appui ne les attend (presque) jamais ; un
 * chargement raté se retente à l'appui suivant.
 */
export function lazyWheel(
  dialog: HTMLDialogElement,
  log: LogFn,
  load: () => Promise<{ setupWheel: (d: HTMLDialogElement) => Wheel }> = () => import('./wheel-picker'),
  idle: (run: () => void) => unknown = typeof requestIdleCallback === 'function' ? (run) => requestIdleCallback(run) : (run) => setTimeout(run, 1500),
): Wheel {
  let loading: Promise<Wheel> | undefined;
  const ready = () =>
    (loading ??= load().then(
      (m) => m.setupWheel(dialog),
      (e: unknown) => {
        loading = undefined;
        throw e;
      },
    ));
  const failed = (e: unknown) => log(`roulettes indisponibles (${e instanceof Error ? e.message : String(e)})`);
  idle(() => void ready().catch(failed));
  return { open: (request) => void ready().then((w) => w.open(request)).catch(failed) };
}
