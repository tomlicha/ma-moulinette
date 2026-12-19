/** La saison d'hiver : du 1er décembre au dernier jour de février compris, à l'heure de l'appareil. Montréal et Mont-Tremblant se couvrent alors de neige. */
export function isWinterSeason(date: Date): boolean {
  const month = date.getMonth() + 1;
  return month === 12 || month === 1 || month === 2;
}

/** L'hiver est-il à l'image ? `forced` (paramètre de page, en développement seulement) : `'1'` le force, `'0'` le coupe ; sinon la date décide. */
export function winterOn(date: Date, forced?: string | null): boolean {
  if (forced === '1') return true;
  if (forced === '0') return false;
  return isWinterSeason(date);
}
