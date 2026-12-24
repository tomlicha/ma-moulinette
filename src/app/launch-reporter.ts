import type { KeyValueStore } from '../shared/util/key-value-store';

export const LAUNCH_UNAVAILABLE_KEY = 'mamoulinette.launchUnavailableReported';

/**
 * Envoie l'issue de la reconnexion au lancement, une fois par page. « Non proposée par ce navigateur » ne change pas d'un
 * lancement à l'autre : elle ne part qu'une fois par appareil, pour ne pas noyer les vrais rapports.
 */
export class LaunchReporter {
  private reported = false;

  constructor(
    private readonly store: Pick<KeyValueStore, 'getItem' | 'setItem'>,
    private readonly flush: (reason: string) => void,
  ) {}

  report(why: string): void {
    if (this.reported) return;
    this.reported = true;
    if (why === 'launch-unavailable') {
      if (this.store.getItem(LAUNCH_UNAVAILABLE_KEY)) return;
      this.store.setItem(LAUNCH_UNAVAILABLE_KEY, '1');
    }
    this.flush(why);
  }
}
