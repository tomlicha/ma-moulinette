import bikeUrl from '../../assets/bike.glb?url';
import garageUrl from '../../assets/garage.glb?url';
import garageFUrl from '../../assets/garage-f.glb?url';
import type { Figure } from '../../shared/figure';
import shoesUrl from '../../assets/shoes.glb?url';

/**
 * Demande les modèles de la première image du garage sans attendre three.js : à part, ce petit morceau arrive avant lui,
 * et le chargeur trouve ensuite les fichiers déjà là (même adresse, même mode : un seul téléchargement). N'importe rien
 * de la 3D. Seul le personnage porté (`figure`) est demandé.
 */
export function preloadGarageModels(doc: Document, figure: Figure = 'm'): void {
  for (const href of [figure === 'f' ? garageFUrl : garageUrl, bikeUrl, shoesUrl]) {
    const link = doc.createElement('link');
    link.rel = 'preload';
    link.as = 'fetch';
    link.crossOrigin = 'anonymous';
    link.href = href;
    doc.head.append(link);
  }
}
