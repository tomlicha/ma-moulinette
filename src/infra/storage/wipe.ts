/** Efface tout ce que l'application garde dans ce navigateur : réglages, séances, appareils connus, journal. */
export function wipeBrowserStorage(): void {
  for (const area of [() => localStorage, () => sessionStorage]) {
    try {
      area().clear();
    } catch {
      // stockage bloqué : rien n'y a été gardé
    }
  }
}
