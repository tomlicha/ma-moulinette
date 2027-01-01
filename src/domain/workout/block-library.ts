import { tr } from '../../shared/i18n/tr';
import type { KeyValueStore } from '../../shared/util/key-value-store';
import type { ChangeJournal } from './change-journal';
import type { EditorBlock } from './blocks';
import type { Sport } from './model';
import { newId as randomId } from '../../shared/util/uuid';

export interface SavedBlock {
  id: string;
  name: string;
  blocks: EditorBlock[];
  /** Absent : vélo. Un bloc de course n'est proposé que dans une séance de course, et inversement. */
  sport?: Sport;
  updatedAt: number;
}

const KEY = 'mamoulinette.blocks';

/** Contenu d'un bloc tel qu'il est synchronisé avec le compte (src/infra/sync/protocol.ts). */
export const blockBody = (b: SavedBlock) => ({ name: b.name, blocks: b.blocks, ...(b.sport === 'run' ? { sport: b.sport } : {}) });

/**
 * « Mes blocs » : blocs mis de côté par l'utilisateur depuis l'éditeur, gardés dans son navigateur et synchronisés
 * avec son compte (comme les séances).
 */
export class BlockLibrary {
  constructor(
    private readonly store: KeyValueStore,
    private readonly newId: () => string = randomId,
    private readonly journal?: ChangeJournal,
  ) {}

  list(): SavedBlock[] {
    try {
      const raw = JSON.parse(this.store.getItem(KEY) ?? '[]') as unknown;
      if (!Array.isArray(raw)) return [];
      return (raw as SavedBlock[])
        .filter((b) => b && typeof b.id === 'string' && typeof b.name === 'string' && Array.isArray(b.blocks) && b.blocks.length > 0)
        .sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
      return [];
    }
  }

  /** Ajoute le bloc (ou les blocs) à la bibliothèque ; une erreur de quota remonte : l'éditeur doit dire que c'est raté. */
  save(name: string, blocks: EditorBlock[], now = Date.now(), sport?: Sport): SavedBlock {
    const saved: SavedBlock = { id: this.newId(), name: name.trim() || tr('Bloc sans nom'), blocks: structuredClone(blocks), ...(sport === 'run' ? { sport } : {}), updatedAt: now };
    this.store.setItem(KEY, JSON.stringify([saved, ...this.list()]));
    this.journal?.record('block', saved.id, blockBody(saved), saved.updatedAt);
    return saved;
  }

  remove(id: string, now = Date.now()) {
    this.store.setItem(KEY, JSON.stringify(this.list().filter((b) => b.id !== id)));
    this.journal?.record('block', id, null, now);
  }

  /** Blocs venus du compte (remplacés ou ajoutés) et supprimés ailleurs ; rien n'est noté dans le journal. */
  merge(put: SavedBlock[], drop: string[]) {
    const gone = new Set([...drop, ...put.map((b) => b.id)]);
    this.store.setItem(KEY, JSON.stringify([...put, ...this.list().filter((b) => !gone.has(b.id))]));
  }

  /** Efface tous les blocs, sans rien noter (changement de compte). */
  clear() {
    this.store.setItem(KEY, '[]');
  }
}
