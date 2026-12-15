import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { StoredPerf } from '../../src/infra/telemetry/perf.ts';
import type { PerfStore } from '../../src/infra/telemetry/receiver.ts';

/** Mesures de fluidité en un fichier JSON lignes (développement et `tools/log-server.ts`). */
export function createFilePerfStore(path: string): PerfStore {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    append(report, now) {
      const run = async () => {
        await mkdir(dirname(path), { recursive: true });
        await appendFile(path, JSON.stringify({ ...report, receivedAt: now }) + '\n', 'utf8');
      };
      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
    async list({ limit }) {
      let text: string;
      try {
        text = await readFile(path, 'utf8');
      } catch {
        return [];
      }
      return text
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as StoredPerf)
        .reverse()
        .slice(0, limit);
    },
  };
}
