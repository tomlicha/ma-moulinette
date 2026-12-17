/**
 * Le nom imprimé dans le dos de la combinaison : celui du compte du cycliste. Les personnages qui portent la
 * combinaison (garage, sortie, miroir du vestiaire) le lisent ici et se redessinent quand il change ; la composition
 * l'y met dès que le compte est connu. Sans compte, la combinaison ne porte pas de nom.
 */
let current = '';
const listeners = new Set<() => void>();

export const wearerName = {
  get: (): string => current,
  set(name: string): void {
    const next = name.trim();
    if (next === current) return;
    current = next;
    for (const l of [...listeners]) l();
  },
  /** Rappelé à chaque changement ; rend la fonction qui se désabonne. */
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
