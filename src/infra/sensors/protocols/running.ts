import type { Measurement } from '../types';
import { Reader } from './decoders';

/**
 * Trames Bluetooth de la course à pied : tapis FTMS (Treadmill Data 0x2ACD) et capteur de foulée (Running Speed and
 * Cadence 0x2A53, celui des Stryd, Polar Stride, Garmin, Zwift RunPod). Spécifications Bluetooth SIG : FTMS 1.0 § 4.9,
 * RSCS 1.0 § 3.1.
 */

/**
 * Lit les champs facultatifs de fin de trame. Des tapis et capteurs annoncent un champ sans l'envoyer, ou coupent la
 * trame : on garde ce qui a été lu (les champs obligatoires l'ont été avant) au lieu de jeter toute la mesure.
 */
function tolerant(read: () => void): void {
  try {
    read();
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
  }
}

/** Inclinaison « non disponible » d'un tapis FTMS. */
const INCLINE_UNKNOWN = 0x7fff;

/**
 * FTMS Treadmill Data (0x2ACD). Comme pour le vélo, le bit 0 est inversé : 0 = vitesse présente. Un tapis peut répartir
 * ses champs sur plusieurs trames (« More Data ») : chacune se lit seule, le regroupement est à la charge de l'appelant.
 * La puissance d'un tapis (bit 12) n'est pas reprise : c'est celle du moteur, pas celle du coureur.
 */
export function decodeTreadmillData(b: Uint8Array): Omit<Measurement, 't'> {
  const r = new Reader(b);
  const flags = r.u16();
  const m: Omit<Measurement, 't'> = {};
  if (!(flags & 0x0001)) m.speedKmh = r.u16() / 100;
  tolerant(() => {
    if (flags & 0x0002) r.skip(2); // vitesse moyenne
    if (flags & 0x0004) m.distanceM = r.u24();
    if (flags & 0x0008) {
      const incline = r.s16();
      if (incline !== INCLINE_UNKNOWN) m.inclinePct = incline / 10;
      r.skip(2); // angle de rampe
    }
    if (flags & 0x0010) r.skip(4); // dénivelé positif et négatif
    if (flags & 0x0020) r.skip(1); // allure instantanée
    if (flags & 0x0040) r.skip(1); // allure moyenne
    if (flags & 0x0080) r.skip(5); // énergie : total, par heure, par minute
    if (flags & 0x0100) m.heartRateBpm = r.u8() || undefined;
  });
  return m;
}

/** Ce que le tapis sait faire, lu dans FTMS Feature (0x2ACC). */
export interface TreadmillFeatures {
  /** Il mesure l'inclinaison de sa bande. */
  incline: boolean;
  /** Il accepte une consigne d'inclinaison (Set Target Inclination). */
  inclineControl: boolean;
}

export function decodeTreadmillFeature(b: Uint8Array): TreadmillFeatures {
  const r = new Reader(b);
  const machine = r.u32();
  const target = r.u32();
  return { incline: !!(machine & (1 << 3)), inclineControl: !!(target & (1 << 1)) };
}

/** Supported Inclination Range (0x2AD5), en % : bornes et pas. */
export function decodeInclinationRange(b: Uint8Array): { min: number; max: number; step: number } {
  const r = new Reader(b);
  return { min: r.s16() / 10, max: r.s16() / 10, step: r.u16() / 10 };
}

/** Une trame RSC Measurement (0x2A53), telle qu'émise. */
export interface RscFrame {
  speedMs: number;
  /** Cadence brute : pas ou foulées par minute selon le capteur (voir `stepCadence`). */
  cadence: number;
  /** Longueur de la foulée ou du pas, en m, si le capteur la donne. */
  strideLengthM?: number;
  /** Distance totale du capteur, en m. */
  totalDistanceM?: number;
  /** Le capteur distingue la course (true) de la marche (false), s'il le sait. */
  running?: boolean;
}

/** RSC Measurement (0x2A53) : vitesse en 1/256 m/s, cadence par minute, foulée en cm, distance en dm. */
export function decodeRsc(b: Uint8Array, statusSupported = true): RscFrame {
  const r = new Reader(b);
  const flags = r.u8();
  const frame: RscFrame = { speedMs: r.u16() / 256, cadence: r.u8() };
  tolerant(() => {
    if (flags & 0x01) frame.strideLengthM = r.u16() / 100;
    if (flags & 0x02) frame.totalDistanceM = r.u32() / 10;
  });
  if (statusSupported) frame.running = !!(flags & 0x04);
  return frame;
}

/** RSC Feature (0x2A54) : le capteur sait-il dire s'il court ou marche (bit 2) ? */
export function rscStatusSupported(b: Uint8Array): boolean {
  return !!(new Reader(b).u16() & (1 << 2));
}

/** Vitesse qui sépare la marche de la course quand le capteur ne le dit pas, en m/s (6,8 km/h). */
const WALK_RUN_MS = 1.9;

/**
 * Cadence en pas par minute. La norme parle de pas, mais certains capteurs comptent des foulées (un appui du même
 * pied, soit deux pas) : 85 en courant au lieu de 170. Une cadence trop basse pour l'allure est donc doublée : sous
 * 125 en courant (personne ne court à moins de 125 pas par minute), sous 75 en marchant.
 */
export function stepCadence(frame: Pick<RscFrame, 'cadence' | 'speedMs' | 'running'>): number | undefined {
  if (!(frame.cadence > 0)) return undefined;
  const running = frame.running ?? frame.speedMs >= WALK_RUN_MS;
  return frame.cadence < (running ? 125 : 75) ? frame.cadence * 2 : frame.cadence;
}
