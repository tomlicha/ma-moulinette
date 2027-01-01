import { tr } from '../../shared/i18n/tr';
import { BLOCK_LABEL, blockDurationS, DISTANCE_LIMITS_M, type EditorBlock } from './blocks';
import { DISTANCE_STEP_M, formatDistance, rideScale, type IntensityScale } from './scale';

const MIN_S = 5;
const round2 = (x: number) => Math.round(x * 100) / 100;
const clampPower = (x: number) => Math.min(3, Math.max(0.05, round2(x)));
const clampDistance = (m: number) => Math.min(DISTANCE_LIMITS_M.max, Math.max(DISTANCE_LIMITS_M.min, Math.round(m)));

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const pct = (f: number) => `${Math.round(f * 100)} %`;
/** Ce que dure une partie : sa distance si elle se court à la distance, sinon son temps. */
const amount = (s: number, m: number | undefined) => (m === undefined ? mmss(s) : formatDistance(m));

/** Puissance principale d'un bloc (l'effort pour des intervalles), relevée ou abaissée de `delta` (fraction de FTP). */
export function nudgePower(b: EditorBlock, delta: number): EditorBlock {
  switch (b.type) {
    case 'steady':
      return { ...b, power: clampPower(b.power + delta), ...(b.powerTo === undefined ? {} : { powerTo: clampPower(b.powerTo + delta) }) };
    case 'intervals':
      return { ...b, onPower: clampPower(b.onPower + delta) };
    case 'warmup':
    case 'cooldown':
    case 'ramp':
      return { ...b, from: clampPower(b.from + delta), to: clampPower(b.to + delta) };
    case 'free':
      return b;
  }
}

/**
 * Durée principale d'un bloc (l'effort pour des intervalles), allongée ou raccourcie de `delta` secondes. Une partie
 * courue à la distance s'allonge ou se raccourcit de 100 m dans le sens de `delta`.
 */
export function nudgeDuration(b: EditorBlock, delta: number): EditorBlock {
  const dm = Math.sign(delta) * DISTANCE_STEP_M;
  if (b.type === 'intervals') return b.onM !== undefined ? { ...b, onM: clampDistance(b.onM + dm) } : { ...b, onS: Math.max(MIN_S, b.onS + delta) };
  if (b.type === 'steady' && b.distanceM !== undefined) return { ...b, distanceM: clampDistance(b.distanceM + dm) };
  return { ...b, durationS: Math.max(MIN_S, b.durationS + delta) };
}

/** Transforme un bloc d'intervalles en paliers séparés, pour modifier une répétition sans toucher aux autres. */
export function splitIntervals(b: EditorBlock): EditorBlock[] {
  if (b.type !== 'intervals') return [b];
  const out: EditorBlock[] = [];
  for (let i = 0; i < b.repeat; i++) {
    out.push({ type: 'steady', durationS: b.onS, power: b.onPower, ...(b.cadenceRpm ? { cadenceRpm: b.cadenceRpm } : {}), ...(b.onM !== undefined ? { distanceM: b.onM } : {}) });
    out.push({ type: 'steady', durationS: b.offS, power: b.offPower, ...(b.restCadenceRpm ? { cadenceRpm: b.restCadenceRpm } : {}), ...(b.offM !== undefined ? { distanceM: b.offM } : {}) });
  }
  return out;
}

/** Début et fin de chaque bloc, en secondes depuis le départ. */
export function blockRanges(blocks: EditorBlock[]): { start: number; end: number }[] {
  let t = 0;
  return blocks.map((b) => {
    const start = t;
    t += blockDurationS(b);
    return { start, end: t };
  });
}

/** Bloc couvrant l'instant `t` ; au-delà de la fin, le dernier. */
export function blockIndexAt(blocks: EditorBlock[], t: number): number {
  const ranges = blockRanges(blocks);
  const i = ranges.findIndex((r) => t >= r.start && t < r.end);
  return i < 0 ? ranges.length - 1 : i;
}

/** Résumé court pour la bande de structure : « 10:00 · 45→75 % », « 3 × (10:00 à 95 % + 5:00 à 55 %) », « 5 × (1 000 m à 105 % + 2:00 à 65 %) ». */
export function blockShort(b: EditorBlock): string {
  switch (b.type) {
    case 'warmup':
    case 'cooldown':
    case 'ramp':
      return `${mmss(b.durationS)} · ${Math.round(b.from * 100)}→${pct(b.to)}`;
    case 'steady':
      return `${amount(b.durationS, b.distanceM)} · ${b.powerTo === undefined || b.powerTo === b.power ? pct(b.power) : `${pct(b.power)}–${pct(b.powerTo)}`}`;
    case 'intervals':
      return tr('{repeat} × ({on} à {onPower} + {off} à {offPower})', { repeat: b.repeat, on: amount(b.onS, b.onM), onPower: pct(b.onPower), off: amount(b.offS, b.offM), offPower: pct(b.offPower) });
    case 'free':
      return tr('{durationS} · libre', { durationS: mmss(b.durationS) });
  }
}

/**
 * Phrase complète du bloc sélectionné, avec la valeur réelle et la zone : ce que le sportif va réellement faire. `scale`
 * est l'échelle de la séance (pour le vélo, une FTP en W suffit) : watts à vélo, allures en course à pied.
 */
export function describeBlock(b: EditorBlock, scale: number | IntensityScale): string {
  const sc = typeof scale === 'number' ? rideScale(scale) : scale;
  const v = (f: number) => sc.value(f);
  const zone = (f: number) => sc.zoneName(sc.zoneOf(f));
  switch (b.type) {
    case 'warmup':
    case 'cooldown':
    case 'ramp':
      return tr('{label} · {duration} de {from} à {to} ({fromValue} → {toValue})', { label: BLOCK_LABEL[b.type], duration: mmss(b.durationS), from: pct(b.from), to: pct(b.to), fromValue: v(b.from), toValue: v(b.to) });
    case 'steady':
      return b.powerTo === undefined || b.powerTo === b.power
        ? tr('Palier · {amount} à {power} ({value}, {zone})', { amount: amount(b.durationS, b.distanceM), power: pct(b.power), value: v(b.power), zone: zone(b.power) })
        : tr('Palier · {amount} entre {power} et {powerTo} ({value}–{valueTo})', { amount: amount(b.durationS, b.distanceM), power: pct(b.power), powerTo: pct(b.powerTo), value: v(b.power), valueTo: v(b.powerTo) });
    case 'intervals':
      return tr('Intervalles · {repeat} × {on} à {onPower} ({onValue}, {zone}), récupération {off} à {offPower} ({offValue})', { repeat: b.repeat, on: amount(b.onS, b.onM), onPower: pct(b.onPower), onValue: v(b.onPower), zone: zone(b.onPower), off: amount(b.offS, b.offM), offPower: pct(b.offPower), offValue: v(b.offPower) });
    case 'free':
      return sc.sport === 'run' ? tr('Libre · {duration} sans consigne d’allure', { duration: mmss(b.durationS) }) : tr('Libre · {duration} sans consigne de puissance', { duration: mmss(b.durationS) });
  }
}

/** La partie d'un bloc que l'on règle : l'effort ou la récupération d'un intervalle, ou le bloc entier. */
export type BlockPart = 'on' | 'off' | 'block';

/** Distance de la partie `part`, en m, si elle se court à la distance. */
export function partDistance(b: EditorBlock, part: BlockPart): number | undefined {
  if (b.type === 'intervals') return part === 'off' ? b.offM : b.onM;
  return b.type === 'steady' ? b.distanceM : undefined;
}

/** La partie peut se courir à la distance : un palier, l'effort ou la récupération d'un intervalle. */
export const canRunDistance = (b: EditorBlock) => b.type === 'steady' || b.type === 'intervals';

/**
 * Course à pied : la partie `part` se court à la distance (`byDistance`) ou au temps. Passer à la distance garde ce
 * qu'elle couvrait à son allure, arrondi à 100 m ; revenir au temps garde sa durée estimée, arrondie à 5 s.
 */
export function setPartByDistance(b: EditorBlock, part: BlockPart, byDistance: boolean, thresholdPaceSPerKm: number): EditorBlock {
  if (!canRunDistance(b) || (partDistance(b, part) !== undefined) === byDistance) return b;
  const speed = 1000 / thresholdPaceSPerKm;
  const toM = (s: number, f: number) => clampDistance(Math.max(DISTANCE_STEP_M, Math.round((s * f * speed) / DISTANCE_STEP_M) * DISTANCE_STEP_M));
  const toS = (s: number) => Math.max(MIN_S, Math.round(s / 5) * 5);
  if (b.type === 'steady') {
    if (byDistance) return { ...b, distanceM: toM(b.durationS, b.power) };
    const { distanceM: _drop, ...rest } = b;
    return { ...rest, durationS: toS(b.durationS) };
  }
  if (b.type !== 'intervals') return b;
  if (part === 'off') {
    if (byDistance) return { ...b, offM: toM(b.offS, b.offPower) };
    const { offM: _drop, ...rest } = b;
    return { ...rest, offS: toS(b.offS) };
  }
  if (byDistance) return { ...b, onM: toM(b.onS, b.onPower) };
  const { onM: _drop, ...rest } = b;
  return { ...rest, onS: toS(b.onS) };
}

/** Règle la distance de la partie `part`, en m (bornée). */
export function setPartDistance(b: EditorBlock, part: BlockPart, m: number): EditorBlock {
  const d = clampDistance(m);
  if (b.type === 'steady') return { ...b, distanceM: d };
  if (b.type === 'intervals') return part === 'off' ? { ...b, offM: d } : { ...b, onM: d };
  return b;
}
