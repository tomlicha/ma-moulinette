import { splitStepM } from './timer';

/** Le temps qu'a mis un effort gardé pour atteindre `atM` mètres après le départ, interpolé entre ses passages. */
export function timeAtMs(ref: { splitsMs: readonly number[] }, lengthM: number, atM: number): number {
  const { splitsMs } = ref;
  const n = splitsMs.length;
  if (atM <= 0 || n === 0) return 0;
  if (atM >= lengthM) return splitsMs[n - 1]!;
  const step = splitStepM(lengthM);
  const i = Math.min(n - 1, Math.floor(atM / step));
  const fromM = i * step;
  const fromMs = i === 0 ? 0 : splitsMs[i - 1]!;
  const toM = i === n - 1 ? lengthM : fromM + step;
  return fromMs + ((atM - fromM) / (toM - fromM)) * (splitsMs[i]! - fromMs);
}

/** Avance (< 0) ou retard (> 0) sur la référence au même endroit, en ms. */
export function gapMs(ref: { splitsMs: readonly number[] }, lengthM: number, atM: number, elapsedMs: number): number {
  return Math.round(elapsedMs - timeAtMs(ref, lengthM, atM));
}

/** « −4 s », « +12 s », « 0 s ». */
export function formatDelta(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 0 ? `−${-s} s` : s > 0 ? `+${s} s` : '0 s';
}
