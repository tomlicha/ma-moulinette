import { createDeviceReporter } from './device-reporter';
import type { TrainerRecord } from './device';
import { LogBuffer } from './log-buffer';
import { PerfCollector, type PerfContext, type PerfSample } from './perf';
import { createPerfReporter } from './perf-reporter';
import { createReporter } from './reporter';
import type { LogLevel } from '../../shared/util/log';
import { newId } from '../../shared/util/uuid';

export interface TelemetryOptions {
  /** État du moment, joint à chaque rapport (trainer, connexion…). Appelé au moment de l'envoi. */
  context: () => Record<string, unknown>;
  /** Journal visible de la page : y sont aussi inscrites les erreurs que le navigateur remonte seul. */
  log: (msg: string) => void;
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
  perf(sample: PerfSample, ctx: PerfContext): void;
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

  // La fiche du trainer part même sans erreur, une fois, puis quand elle change (src/infra/telemetry/device-reporter.ts).
  const token = (import.meta.env.VITE_LOG_TOKEN as string | undefined) || undefined;
  const devices = createDeviceReporter({ endpoint: url.replace(/ingest$/, 'device'), token, userAgent: navigator.userAgent });

  // La fluidité de la vue 3D part sans erreur, résumée par fenêtres (src/infra/telemetry/perf.ts), avec le même identifiant.
  const perfReporter = createPerfReporter({
    endpoint: url.replace(/ingest$/, 'perf'),
    token,
    userAgent: navigator.userAgent,
    device: () => ({
      dpr: window.devicePixelRatio,
      width: window.innerWidth,
      height: window.innerHeight,
      ...(navigator.hardwareConcurrency ? { cores: navigator.hardwareConcurrency } : {}),
      ...((navigator as { deviceMemory?: number }).deviceMemory ? { memoryGb: (navigator as { deviceMemory?: number }).deviceMemory } : {}),
    }),
  });
  const perf = new PerfCollector();
  const sendPerf = (summary: ReturnType<PerfCollector['flush']>) => {
    if (summary) void perfReporter.send(summary);
  };
  // Écran masqué ou page fermée : la fenêtre en cours part telle quelle (keepalive).
  addEventListener('pagehide', () => sendPerf(perf.flush()));
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') sendPerf(perf.flush());
  });

  return {
    perf(sample, ctx) {
      sendPerf(perf.add(sample, ctx, performance.now()));
    },
    record(msg, level) {
      reporter.notify(buffer.add(msg, level));
    },
    trainer(t) {
      void devices.report(t);
    },
    /** Envoie le journal tel quel, sans attendre une erreur (ex. issue de la reconnexion au lancement). */
    flush(reason) {
      void reporter.flush(reason);
    },
  };
}
