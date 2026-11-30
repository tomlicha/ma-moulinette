/** La saison de Noël : du 25 novembre au 6 janvier compris, à l'heure de l'appareil. Le monde se décore alors. */
export function isChristmasSeason(date: Date): boolean {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return (month === 11 && day >= 25) || month === 12 || (month === 1 && day <= 6);
}
