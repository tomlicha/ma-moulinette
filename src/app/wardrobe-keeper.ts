import { checkWardrobe, EMPTY_WARDROBE, mergeWardrobes, type Wardrobe } from '../domain/progress/wardrobe/saved';
import type { SyncSource } from '../infra/sync/client';
import type { SyncJournal } from '../infra/sync/journal';
import type { SyncItem } from '../infra/sync/protocol';
import type { KeyValueStore } from '../shared/util/key-value-store';
import { TypedEmitter } from '../shared/util/typed-emitter';

const SYNC_ID = 'wardrobe';

/**
 * Le vestiaire du coureur (docs/design/defis.md) : gardé sur l'appareil et avec le compte. Une seule responsabilité : le
 * retenir et le relier à la synchronisation ; les règles du choix sont dans domain/progress/wardrobe.
 */
export class WardrobeKeeper extends TypedEmitter<{ changed: [] }> implements SyncSource {
  readonly kind = 'setting' as const;
  static readonly KEY = 'mamoulinette.wardrobe';

  constructor(
    private readonly store: KeyValueStore,
    private readonly journal: Pick<SyncJournal, 'record' | 'stamp'>,
  ) {
    super();
  }

  current(): Wardrobe {
    return this.read() ?? EMPTY_WARDROBE;
  }

  /** Un choix ou un changement de tenue fait sur l'appareil. */
  save(wardrobe: Wardrobe): void {
    if (JSON.stringify(wardrobe) === JSON.stringify(this.current())) return;
    this.write(wardrobe);
    this.journal.record('setting', SYNC_ID, wardrobe);
    this.emit('changed');
  }

  all(): SyncItem[] {
    const mine = this.read();
    return mine ? [{ kind: 'setting', id: SYNC_ID, body: mine, updatedAt: this.journal.stamp('setting', SYNC_ID) ?? 0 }] : [];
  }

  apply(items: SyncItem[]): void {
    for (const i of items) {
      if (i.id !== SYNC_ID) continue;
      const theirs = checkWardrobe(i.body);
      if (!theirs) continue;
      const merged = mergeWardrobes(theirs, this.current());
      this.write(merged);
      // Le compte ignorait des choix ou des achats faits ici (ou une app d'avant la boutique) : le tout repart avec un horodatage neuf.
      const more = (k: 'choices' | 'bought') => Object.keys(merged[k] ?? {}).length > Object.keys(theirs[k] ?? {}).length;
      if (more('choices') || more('bought')) this.journal.record('setting', SYNC_ID, merged);
      this.emit('changed');
    }
  }

  clear(): void {
    this.write(undefined);
    this.emit('changed');
  }

  private read(): Wardrobe | undefined {
    try {
      return checkWardrobe(JSON.parse(this.store.getItem(WardrobeKeeper.KEY) ?? 'null'));
    } catch {
      return undefined;
    }
  }

  private write(wardrobe: Wardrobe | undefined): void {
    try {
      if (wardrobe) this.store.setItem(WardrobeKeeper.KEY, JSON.stringify(wardrobe));
      else this.store.removeItem(WardrobeKeeper.KEY);
    } catch {
      // stockage bloqué : la tenue vaut pour la session seulement
    }
  }
}
