/** Mesures tirées d'une suite de puissances à 1 Hz : le récapitulatif et le carnet des sorties les calculent pareil. */

/** Puissance normalisée (moyenne glissante sur 30 s) ; `undefined` sous 30 s de données. Une seconde sans mesure compte pour 0 W. */
export function normalizedPower(power: number[]): number | undefined {
  if (power.length < 30) return undefined;
  let sum = 0;
  let acc = 0;
  let n = 0;
  for (let i = 0; i < power.length; i++) {
    sum += power[i]!;
    if (i >= 30) sum -= power[i - 30]!;
    if (i >= 29) {
      acc += (sum / 30) ** 4;
      n++;
    }
  }
  return (acc / n) ** 0.25;
}

/** Charge de l'effort rapportée à la FTP : une heure à la FTP vaut 100. */
export const trainingLoad = (seconds: number, normalizedW: number, ftpW: number): number =>
  ((seconds * normalizedW * (normalizedW / ftpW)) / (ftpW * 3600)) * 100;
