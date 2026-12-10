import bikeUrl from '../../assets/bike.glb?url';
import garageUrl from '../../assets/garage.glb?url';
import shoesUrl from '../../assets/shoes.glb?url';

/**
 * Demande les modèles de la première image du garage sans attendre three.js : à part, ce petit morceau arrive avant lui,
 * et le chargeur trouve ensuite les fichiers déjà là (même adresse, même mode : un seul téléchargement). N'importe rien
 * de la 3D.
 */
export function preloadGarageModels(doc: Document): void {
  for (const href of [garageUrl, bikeUrl, shoesUrl]) {
    const link = doc.createElement('link');
    link.rel = 'preload';
    link.as = 'fetch';
    link.crossOrigin = 'anonymous';
    link.href = href;
    doc.head.append(link);
  }
}
