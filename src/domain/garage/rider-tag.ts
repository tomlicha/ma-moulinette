import { formatPace } from '../run/pace';
import { wattsPerKg } from '../sim/rider-limits';

/** L'étiquette posée sur le personnage du garage : ce qu'on veut lire sans ouvrir sa fiche, selon le sport. */
export function riderTag(sport: 'bike' | 'run', v: { ftpW: number; massKg: number; paceSPerKm: number }): string {
  return sport === 'run' ? `Moi · ${formatPace(v.paceSPerKm)} /km` : `Moi · ${v.ftpW} W · ${wattsPerKg(v.ftpW, v.massKg)} W/kg`;
}
