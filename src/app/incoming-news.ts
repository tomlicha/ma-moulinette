import type { WhatsNewEntry } from '../domain/whatsnew/entries';
import type { Lang } from '../shared/i18n/lang';
import { incomingNews, type Incoming } from '../domain/whatsnew/incoming';
import type { WhatsNewMarks } from './whats-new-marks';

/**
 * Les nouveautés de la version qui attend, montrées dans l'invitation à mettre à jour : les lire, et retenir qu'elles ont
 * été présentées quand le cycliste met à jour, pour que la carte ne les répète pas après le rechargement. Elles restent
 * non lues : le point orange et le journal les gardent.
 */
export class IncomingNews {
  private current: Incoming | undefined;

  constructor(
    private readonly deps: {
      published: () => Promise<unknown>;
      known: readonly WhatsNewEntry[];
      marks: Pick<WhatsNewMarks, 'get' | 'raise'>;
      now: () => number;
      lang?: Lang;
    },
  ) {}

  async load(): Promise<Incoming | undefined> {
    this.current = incomingNews(await this.deps.published(), this.deps.known, this.deps.marks.get('announced'), this.deps.now(), this.deps.lang);
    return this.current;
  }

  /** Le cycliste met à jour : ce qui vient d'être montré ne sera pas annoncé une seconde fois. */
  accept(): void {
    if (this.current) this.deps.marks.raise('announced', this.current.newestId);
  }
}
