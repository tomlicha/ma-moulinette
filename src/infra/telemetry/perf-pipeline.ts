import { PerfCollector, type PerfSample, type PerfSummary } from './perf';
import { createPerfReporter } from './perf-reporter';

export interface PerfPipeline {
  /** Un échantillon de fluidité de la vue 3D (toutes les 500 ms). */
  add(sample: PerfSample): void;
}

/**
 * La collecte de fluidité, branchée sur le navigateur : agrège (`PerfCollector`), envoie (`createPerfReporter`) et ferme la
 * fenêtre en cours quand l'écran se masque ou que la page se ferme. Chargée à la demande par `wiring.ts`, hors du paquet de
 * lancement.
 */
export function createPerfPipeline(opts: { endpoint: string; token?: string }): PerfPipeline {
  const reporter = createPerfReporter({
    endpoint: opts.endpoint,
    token: opts.token,
    userAgent: navigator.userAgent,
    device: () => {
      const memory = (navigator as { deviceMemory?: number }).deviceMemory;
      return {
        dpr: window.devicePixelRatio,
        width: window.innerWidth,
        height: window.innerHeight,
        ...(navigator.hardwareConcurrency ? { cores: navigator.hardwareConcurrency } : {}),
        ...(memory ? { memoryGb: memory } : {}),
      };
    },
  });
  const collector = new PerfCollector();
  const send = (summary: PerfSummary | undefined) => {
    if (summary) void reporter.send(summary);
  };
  addEventListener('pagehide', () => send(collector.flush()));
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') send(collector.flush());
  });
  return { add: (sample) => send(collector.add(sample, performance.now())) };
}
