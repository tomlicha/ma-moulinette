import type { LinkedService } from '../shared/protocol/account-removal';

export interface AccountRemovalDeps {
  /** Efface le compte sur le serveur ; lève si rien n'a été effacé. */
  deleteAccount(): Promise<{ notNotified: LinkedService[] }>;
  /** L'appareil n'appartient plus à aucun compte (infra/sync/journal.ts). */
  releaseDevice(): void;
  /** Relit le compte : la page passe en visiteur. */
  refresh(): Promise<void>;
  /** Efface tout ce que l'application garde dans le navigateur. */
  wipeDevice(): void;
  reload(): void;
  log(msg: string): void;
}

/** Le coureur supprime son compte depuis l'application, et dit ce que devient l'appareil. */
export class AccountRemoval {
  private wiped = false;

  constructor(private readonly deps: AccountRemovalDeps) {}

  async remove(o: { eraseDevice: boolean }): Promise<{ notNotified: LinkedService[] }> {
    const out = await this.deps.deleteAccount();
    // Avant de relire le compte : sans cela, la prochaine connexion prendrait les données de l'appareil pour celles d'un
    // autre compte et les effacerait.
    this.deps.releaseDevice();
    this.wiped = o.eraseDevice;
    if (this.wiped) this.deps.wipeDevice();
    this.deps.log(`compte : supprimé${this.wiped ? ', appareil effacé' : ''}${out.notNotified.length ? ` (non prévenus : ${out.notNotified.join(', ')})` : ''}`);
    await this.deps.refresh();
    return out;
  }

  /** Le coureur a lu la confirmation : un appareil effacé repart d'une application neuve, sans rien de ce qui était en mémoire. */
  finish(): void {
    if (!this.wiped) return;
    this.deps.wipeDevice();
    this.deps.reload();
  }
}
