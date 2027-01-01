import { tr } from '../../shared/i18n/tr';
import { formatPace } from '../run/pace';
import { wattsPerKg } from '../sim/rider-limits';

/** L'étiquette posée sur le personnage du garage : ce qu'on veut lire sans ouvrir sa fiche, selon le sport. */
export function riderTag(sport: 'bike' | 'run', v: { ftpW: number; massKg: number; paceSPerKm: number }): string {
  return sport === 'run' ? tr('Moi · {paceSPerKm} /km', { paceSPerKm: formatPace(v.paceSPerKm) }) : tr('Moi · {ftpW} W · {ftpW2} W/kg', { ftpW: v.ftpW, ftpW2: wattsPerKg(v.ftpW, v.massKg) });
}
