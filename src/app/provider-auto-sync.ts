import type { ProviderSyncResult } from './provider-sync';

/**
 * Resynchronise en arrière-plan les séances d'un fournisseur connecté (démarrage, retour au premier plan, retour du réseau).
 * Une seule synchronisation à la fois : un appel pendant qu'une autre court rend la même promesse. Ne lève jamais d'erreur.
 */
export class ProviderAutoSync {
  private inFlight: Promise<void> | undefined;

  constructor(private readonly deps: {
    label: string;
    isSignedIn: () => boolean;
    isConnected: () => Promise<boolean>;
    sync: () => Promise<ProviderSyncResult>;
    /** Appelée quand des séances ont été créées ou mises à jour. */
    onChanged: () => void;
    log: (message: string) => void;
  }) {}

  run(): Promise<void> {
    if (!this.deps.isSignedIn()) return Promise.resolve();
    if (this.inFlight) return this.inFlight;
    const { label, log } = this.deps;
    this.inFlight = (async () => {
      if (!(await this.deps.isConnected())) return;
      const result = await this.deps.sync();
      if (result.created || result.updated) this.deps.onChanged();
      log(`${label} : ${result.created} créée(s), ${result.updated} mise(s) à jour, ${result.unchanged} inchangée(s), ${result.skipped} ignorée(s).`);
      for (const error of result.errors) log(`${label} : ${error}`);
    })().catch((error) => {
      log(`Synchronisation ${label} impossible : ${error instanceof Error ? error.message : 'erreur inconnue'}`);
    }).finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }
}
