/** Suppression du compte, entre la page (src/infra/net/account-removal.ts) et le Worker (src/server/account-erasure.ts). */
export const ACCOUNT_DELETE_PATH = '/api/account/delete';

/** Services chez qui un compte peut avoir un accès à retirer quand il est effacé. */
export type LinkedService = 'strava' | 'garmin' | 'intervals' | 'nolio';

export interface AccountDeleted {
  deleted: true;
  /** Services qui n'ont pas pu être prévenus : le coureur y retire l'accès lui-même. */
  notNotified: LinkedService[];
}

/** Le compte dont un appareil porte les données, tel qu'il le dit en demandant qui est connecté. */
export interface DeviceAccount {
  owner: string;
  /** Dernière synchronisation avec ce compte, millisecondes epoch à l'heure du serveur. */
  since: number;
}
