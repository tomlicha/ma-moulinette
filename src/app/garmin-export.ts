/** Page d'import de Garmin Connect (web) : le cycliste y dépose le fichier FIT de sa sortie. */
export const GARMIN_IMPORT_URL = 'https://connect.garmin.com/modern/import-data';

export interface GarminExportDeps {
  /** Encode la sortie et fait télécharger le fichier FIT (`RideExport.downloadFit`). */
  downloadFit(): Promise<void>;
  /** Ouvre une adresse dans un nouvel onglet. */
  openPage(url: string): void;
  log(message: string): void;
}

/**
 * Sortie terminée, vers Garmin Connect. Garmin ne laisse aucune application tierce créer une activité chez lui
 * (docs/integrations/garmin.md) : l'envoi automatique n'existe pas. Ce qu'on peut faire de plus court : télécharger le
 * fichier FIT et ouvrir la page d'import de Garmin, où il ne reste qu'à le déposer.
 */
export class GarminExport {
  constructor(private readonly deps: GarminExportDeps) {}

  /**
   * À appeler dans le geste de l'utilisateur : la page s'ouvre **avant** tout `await`, sinon le navigateur bloque
   * la fenêtre (comme la connexion Strava).
   */
  async run(): Promise<void> {
    this.deps.openPage(GARMIN_IMPORT_URL);
    this.deps.log('Garmin Connect : page d’import ouverte, dépose le fichier FIT téléchargé');
    await this.deps.downloadFit();
  }
}
