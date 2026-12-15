import { installId } from './install-id';
import type { PerfDevice, PerfSummary } from './perf';

export interface PerfReporterOptions {
  /** Adresse de la route `perf` du récepteur. */
  endpoint: string;
  token?: string;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  fetch?: typeof fetch;
  newId?: () => string;
  userAgent?: string;
  device: () => PerfDevice;
}

/** Envoie un résumé de fluidité. Un envoi raté (hors ligne) est perdu : ces mesures ne valent pas une file d'attente. Ne lève jamais. */
export function createPerfReporter(opts: PerfReporterOptions) {
  const f = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const storage = () => {
    try {
      return opts.storage ?? localStorage;
    } catch {
      return undefined;
    }
  };
  return {
    async send(perf: PerfSummary): Promise<boolean> {
      try {
        const res = await f(opts.endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
          body: JSON.stringify({ install: installId(storage(), opts.newId), userAgent: opts.userAgent, device: opts.device(), perf }),
          keepalive: true,
        });
        return res.ok;
      } catch {
        return false;
      }
    },
  };
}
