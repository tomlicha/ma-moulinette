import type { Plugin } from 'vite';

/**
 * En développement, Vite pose les styles depuis les modules : sans voile, la page brute (sans mise en forme) s'affiche
 * le temps de les charger. Elle reste cachée, sur un fond uni, jusqu'à ce que `main.ts` ait été exécuté. Le serveur de dev
 * seulement : en production, la feuille de style est dans l'en-tête. L'écran d'erreur de Vite reste visible.
 */
export function bootVeil(): Plugin {
  return {
    name: 'boot-veil',
    apply: 'serve',
    transformIndexHtml: () => [
      { tag: 'style', attrs: { id: 'boot-veil' }, children: 'html{background:#e8d8bb}body>:not(vite-error-overlay){visibility:hidden}', injectTo: 'head' },
      // Les modules s'exécutent dans l'ordre de la page : celui-ci passe après main.ts. Surtout ne pas l'importer ici : Vite
      // ajoute un horodatage à son adresse dans la page, et un import sans lui exécuterait l'application une seconde fois.
      { tag: 'script', attrs: { type: 'module' }, children: "document.getElementById('boot-veil')?.remove();", injectTo: 'body' },
    ],
  };
}
