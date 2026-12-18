import type { GovernorMemory } from './resolution-governor';

/** Le 2 : la mémoire d'avant comptait les à-coups du lancement comme des échecs ; elle est oubliée. */
export const RESOLUTION_MEMORY_KEY = 'mm.resolution2';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const defaultStore = (): Store | undefined => {
  try {
    return localStorage;
  } catch {
    return undefined; // stockage refusé : le régulateur apprend à chaque sortie, comme avant
  }
};

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 16;

/**
 * Ce que le régulateur de résolution a appris de l'appareil, gardé dans le navigateur. Rien de personnel : des densités de
 * pixels et des dates. Une mémoire illisible, ou faite pour un autre écran (densité maximale différente), est ignorée.
 */
export function loadResolutionMemory(max: number, store: Store | undefined = defaultStore()): GovernorMemory | undefined {
  try {
    const raw: unknown = JSON.parse(store?.getItem(RESOLUTION_MEMORY_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return undefined;
    const m = raw as Record<string, unknown>;
    if (m.max !== max || !(m.held === 0 || num(m.held)) || !Array.isArray(m.fails) || m.fails.length > 16) return undefined;
    const fails: GovernorMemory['fails'] = [];
    for (const f of m.fails as Record<string, unknown>[]) {
      if (!f || !num(f.level) || typeof f.count !== 'number' || !(f.count >= 1 && f.count <= 1000) || typeof f.until !== 'number' || !Number.isFinite(f.until)) return undefined;
      fails.push({ level: f.level, count: f.count, until: f.until });
    }
    return { max, held: m.held, fails };
  } catch {
    return undefined;
  }
}

export function saveResolutionMemory(memory: GovernorMemory, store: Store | undefined = defaultStore()): void {
  try {
    store?.setItem(RESOLUTION_MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // ignoré : au pire, l'appareil réapprend
  }
}
