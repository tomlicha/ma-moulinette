import { G, type RiderParams } from './physics';

/**
 * Vitesses virtuelles pour un vélo monté avec un Zwift Cog : un seul pignon réel, donc un braquet réel fixe, et le
 * changement de vitesse est simulé en modulant la pente envoyée au trainer.
 *
 * Deux façons de faire. Avec le protocole Zwift (infra/sensors/protocols/zwift.ts), choisi comme prioritaire sur l'écran Appareils, le
 * trainer reçoit le braquet et fait le calcul lui-même. Sinon, ce module : le trainer reste en mode SIM, piloté par
 * FTMS, Wahoo ou FE-C, et la méthode vaut pour tout trainer pilotable, pas seulement ceux que Zwift déclare
 * compatibles. La compensation du braquet réel vient de SHIFTR (JuergenLeber/SHIFTR, VirtualShifting.md) ; l'échelle
 * des vitesses, elle, n'est pas celle d'un vrai vélo : à cadence de référence sur le plat, chaque vitesse vaut une part
 * de la FTP, de 35 % (la 1ʳᵉ) à 160 % (la 24ᵉ), avec le même écart en proportion d'un cran à l'autre. La physique d'un
 * vrai vélo donnait sur le plat des vitesses basses sous 50 W et des crans très inégaux.
 *
 * Non essayé sur matériel au 14 novembre 2026 : seuls les calculs sont couverts par les tests.
 */

/** Le Zwift Cog a 14 dents (versions 1 et 2). */
export const ZWIFT_COG_TEETH = 14;

/** Les 24 braquets virtuels de Zwift (plateau / pignon), du plus petit au plus grand. */
export const VIRTUAL_GEARS: readonly number[] = [
  0.75, 0.87, 0.99, 1.11, 1.23, 1.38, 1.53, 1.68, 1.86, 2.04, 2.22, 2.4, 2.61, 2.82, 3.03, 3.24, 3.49, 3.74, 3.99, 4.24,
  4.54, 4.84, 5.14, 5.49,
];

/** Développement d'une roue de route 700×25, en mètres : sert à déduire la vitesse du volant depuis la cadence. */
export const WHEEL_CIRC_M = 2.105;

export const CHAINRING_LIMITS = { min: 22, max: 60, default: 34 } as const;

/** Sous cette cadence la mesure est trop bruitée (ou le cycliste est en roue libre) pour en déduire une vitesse. */
const MIN_CADENCE_RPM = 20;

/** Vitesse de départ, de 1 à 24 : le milieu de l'échelle, quel que soit le plateau. */
export const START_GEAR = 12;

/** Cadence à laquelle l'échelle en watts est définie. */
export const REFERENCE_CADENCE_RPM = 85;

/** Part de la FTP demandée sur le plat, à la cadence de référence, par la première et la dernière vitesse. */
export const GEAR_FTP_SHARE = { first: 0.35, last: 1.6 } as const;

/** Puissance demandée sur le plat, à la cadence de référence, par la vitesse `gear` (de 1 à 24). */
export function gearPowerW(gear: number, ftpW: number): number {
  const { first, last } = GEAR_FTP_SHARE;
  return ftpW * first * (last / first) ** ((gear - 1) / (VIRTUAL_GEARS.length - 1));
}

/** Braquet réel avec le Cog : dents du plateau / 14. */
export const realRatio = (chainringTeeth: number) => chainringTeeth / ZWIFT_COG_TEETH;

export const clampGear = (index: number) => Math.min(VIRTUAL_GEARS.length - 1, Math.max(0, Math.round(index)));

/** Paramètres que le trainer applique dans son propre calcul de résistance, à lui envoyer avec la pente. */
export interface TrainerSimModel {
  crr: number;
  /** Coefficient de traînée en kg/m (surface × Cx × densité de l'air) : le trainer applique ½ · cw · v². */
  cw: number;
}

/** Modèle à envoyer au trainer pour que son calcul et celui de l'application partent des mêmes coefficients. */
export const trainerModelFor = (rider: RiderParams): TrainerSimModel => ({
  crr: rider.crr,
  cw: Math.round(rider.airDensity * rider.cdA * 100) / 100, // les trois protocoles le portent au centième
});

export interface GearedGradeInput {
  /** Pente du parcours, en %. */
  gradePct: number;
  /** Vitesse simulée, en m/s : ne sert que sans cadence exploitable. */
  speedMs: number;
  /** Vitesse choisie, de 1 à 24. */
  gear: number;
  /** FTP du cycliste, en watts : elle règle l'échelle des vitesses. */
  ftpW: number;
  /** Braquet réel (plateau / Cog). */
  realRatio: number;
  /** Cadence mesurée ; absente ou trop basse, la vitesse du volant est déduite de la vitesse simulée. */
  cadenceRpm?: number;
  rider: RiderParams;
  trainer: TrainerSimModel;
}

/**
 * Pente à envoyer au trainer pour qu'il oppose, avec son braquet réel, l'effort de la vitesse choisie.
 *
 * Sur le plat, la force au volant est celle qui demande `gearPowerW` à la cadence de référence ; elle ne dépend pas de
 * la cadence, la puissance monte donc avec elle. La pente du parcours s'ajoute comme sur un vrai vélo, démultipliée par
 * k = braquet virtuel / braquet réel : les petites vitesses permettent de monter. Le trainer calcule
 * F = m·g·(crr + sin θ') + ½·cw·v_volant² ; on cherche θ' tel que F soit cette force.
 */
export function gearedGradePct(i: GearedGradeInput): number {
  const virtualRatio = VIRTUAL_GEARS[clampGear(i.gear - 1)]!;
  const k = virtualRatio / i.realRatio;
  const flywheelAt = (cadenceRpm: number) => (cadenceRpm / 60) * i.realRatio * WHEEL_CIRC_M;
  const flat = gearPowerW(i.gear, i.ftpW) / flywheelAt(REFERENCE_CADENCE_RPM);
  const climb = i.rider.massKg * G * Math.sin(Math.atan(i.gradePct / 100)) * k;
  const flywheelMs = i.cadenceRpm !== undefined && i.cadenceRpm >= MIN_CADENCE_RPM ? flywheelAt(i.cadenceRpm) : i.speedMs / k;
  const sin = (flat + climb - 0.5 * i.trainer.cw * flywheelMs * flywheelMs) / (i.rider.massKg * G) - i.trainer.crr;
  const bounded = Math.min(0.7, Math.max(-0.7, sin)); // ±100 % : au-delà aucun protocole ne porte la valeur
  return Math.tan(Math.asin(bounded)) * 100;
}

/** Cadence qu'aurait le cycliste à cette vitesse dans ce braquet : affichée comme repère, jamais envoyée au trainer. */
export const cadenceAt = (speedMs: number, ratio: number) => (speedMs / (ratio * WHEEL_CIRC_M)) * 60;
