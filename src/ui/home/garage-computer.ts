/** Ce que l'écran de l'ordinateur du garage affiche : le compte, puis une ligne par service. */
export interface ComputerScreen {
  title: string;
  lines: { name: string; color: string; on: boolean }[];
}

/** Les services du menu du compte (ui/account/account-chip.ts), par la classe de leur ligne. */
const SERVICES: readonly { cls: string; name: string; color: string }[] = [
  { cls: 'account-menu-strava', name: 'Strava', color: '#FC5200' },
  { cls: 'account-menu-intervals', name: 'intervals.icu', color: '#E03C31' },
  { cls: 'account-menu-garmin', name: 'Garmin Connect', color: '#1A7FC1' },
  { cls: 'account-menu-trainingpeaks', name: 'TrainingPeaks', color: '#0A5DA6' },
  { cls: 'account-menu-final-surge', name: 'Final Surge', color: '#2B8A3E' },
  { cls: 'account-menu-nolio', name: 'Nolio', color: '#1E64E6' },
];

/**
 * Lit, dans le compte posé sur l'ordinateur, ce que son écran doit montrer : le nom du coureur et les services reliés
 * (une ligne « Connecter … » n'est pas reliée). Sans compte : Strava, à relier.
 */
export function readComputerScreen(account: ParentNode): ComputerScreen {
  const who = account.querySelector('.account-who b')?.textContent?.trim();
  if (!who) return { title: 'Connexions', lines: [{ name: 'Strava', color: SERVICES[0]!.color, on: false }] };
  const lines = SERVICES.flatMap((s) => {
    const row = account.querySelector<HTMLElement>(`.${s.cls}`);
    if (!row || row.hidden) return [];
    const label = row.textContent?.trim() ?? '';
    return [{ name: s.name, color: s.color, on: !/^Connecter/i.test(label) }];
  });
  return { title: who, lines };
}
