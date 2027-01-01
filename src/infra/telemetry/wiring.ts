import { watchCspViolations } from './csp-violations';
import type { createDeviceReporter } from './device-reporter';
import type { TrainerRecord } from './device';
import { LogBuffer } from './log-buffer';
import type { PerfSample } from './perf';
import type { PerfPipeline } from './perf-pipeline';
import { createReporter } from './reporter';
import type { LogFn, LogLevel } from '../../shared/util/log';
import { newId } from '../../shared/util/uuid';

export interface TelemetryOptions {
  /** État du moment, joint à chaque rapport (trainer, connexion…). Appelé au moment de l'envoi. */
  context: () => Record<string, unknown>;
  /** Journal visible de la page : y sont aussi inscrites les erreurs que le navigateur remonte seul. */
  log: LogFn;
}

/**
 * Adresse du récepteur : `VITE_LOG_ENDPOINT` (build de production), ou le relais du serveur de dev. Sans l'une ni l'autre,
 * rien ne quitte jamais le navigateur.
 */
function endpoint(): string | undefined {
  const configured = (import.meta.env.VITE_LOG_ENDPOINT as string | undefined)?.trim();
  if (configured) return configured;
  return import.meta.env.DEV ? '/api/logs/ingest' : undefined;
}

const reason = (e: unknown) => (e instanceof Error ? `${e.name} : ${e.message}` : String(e));

export interface Telemetry {
  record(msg: string, level?: LogLevel): void;
  trainer(t: TrainerRecord): void;
  flush(reason: string): void;
  /** Un échantillon de fluidité de la vue 3D (toutes les 500 ms) : agrégé, envoyé par fenêtres de cinq minutes. */
  perf(sample: PerfSample): void;
}

export function setupTelemetry(opts: TelemetryOptions): Telemetry {
  const url = endpoint();
  if (!url) return { record() {}, trainer() {}, flush() {}, perf() {} };

  const buffer = new LogBuffer();
  const reporter = createReporter(buffer, {
    endpoint: url,
    token: (import.meta.env.VITE_LOG_TOKEN as string | undefined) || undefined,
    session: newId(),
    context: () => ({
      ...opts.context(),
      userAgent: navigator.userAgent,
      language: navigator.language,
      online: navigator.onLine,
      secureContext: isSecureContext,
      webBluetooth: 'bluetooth' in navigator,
      getDevices: 'bluetooth' in navigator && typeof navigator.bluetooth.getDevices === 'function',
      page: location.pathname + location.hash,
    }),
  });

  // Une erreur partie hors ligne repart dès que le réseau revient, ou à la fermeture de la page.
  addEventListener('online', () => void reporter.retry('online'));
  addEventListener('pagehide', () => void reporter.retry('pagehide'));
  addEventListener('error', (e) => opts.log(`erreur non gérée : ${e.message} (${e.filename}:${e.lineno})`));
  addEventListener('unhandledrejection', (e) => opts.log(`erreur non gérée (promesse) : ${reason(e.reason)}`));
  watchCspViolations(window, opts.log);

  // La fiche du trainer part même sans erreur, une fois, puis quand elle change (src/infra/telemetry/device-reporter.ts).
  // Chargée à la première connexion d'un trainer, hors du paquet de lancement.
  const token = (import.meta.env.VITE_LOG_TOKEN as string | undefined) || undefined;
  let devices: Promise<ReturnType<typeof createDeviceReporter>> | undefined;
  const deviceEndpoint = url.replace(/ingest$/, 'device');

  // La fluidité de la vue 3D part sans erreur (src/infra/telemetry/perf-pipeline.ts). Chargée au premier échantillon : le
  // budget du paquet de lancement est saturé, et la sortie 3D n'arrive de toute façon qu'après lui.
  let perf: Promise<PerfPipeline> | undefined;
  const perfEndpoint = url.replace(/ingest$/, 'perf');

  return {
    perf(sample) {
      perf ??= import('./perf-pipeline').then((m) => m.createPerfPipeline({ endpoint: perfEndpoint, token }));
      void perf.then((p) => p.add(sample)).catch(() => undefined);
    },
    record(msg, level) {
      reporter.notify(buffer.add(msg, level));
    },
    trainer(t) {
      devices ??= import('./device-reporter').then((m) => m.createDeviceReporter({ endpoint: deviceEndpoint, token, userAgent: navigator.userAgent }));
      void devices.then((d) => d.report(t)).catch(() => undefined);
    },
    /** Envoie le journal tel quel, sans attendre une erreur (ex. issue de la reconnexion au lancement). */
    flush(reason) {
      void reporter.flush(reason);
    },
  };
}
