import { tr } from '../../shared/i18n/tr';
import { HOME_SCENES } from './home-scenes';

/** La scène de l'accueil (`HOME_SCENES`, par son nom) qui illustre chaque parcours. */
export const COURSE_SCENE: Record<string, string> = {
  col: tr('Col des Érables'),
  rive: tr('Rive du lac'),
  'arc-en-ciel': tr('Route arc-en-ciel'),
  velodrome: tr('Vélodrome de Roubaix'),
  stade: tr('Stade'),
  'alpe-dhuez': 'Alpe d’Huez',
  tremblant: 'Mont-Tremblant',
  montreal: 'Montréal',
};

/**
 * La scène SVG qui illustre un parcours, par son identifiant.
 * Les vignettes et le fond cohabitent dans le même document : leurs identifiants SVG doivent être distincts.
 * `prefix` : ce qui sépare les identifiants d'un autre lieu qui montre la même scène (la carte des parcours).
 */
export function courseArt(courseId: string, prefix = 'course-thumb-'): string {
  const name = COURSE_SCENE[courseId];
  const svg = (HOME_SCENES.find((s) => s.name === name) ?? HOME_SCENES[0]!).svg;
  const scope = prefix + courseId + '-';
  const ids = new Map<string, string>();

  // Renomme les déclarations d'identifiants, puis toutes leurs références internes.
  const withPrefixedIds = svg.replace(/\bid=(["'])([^"']+)\1/g, (_match, quote: string, id: string) => {
    const prefixed = scope + id;
    ids.set(id, prefixed);
    return 'id=' + quote + prefixed + quote;
  });

  return withPrefixedIds
    .replace(/url\(\s*(["']?)#([^)"']+)\1\s*\)/g, (match, quote: string, id: string) => {
      const prefixed = ids.get(id);
      return prefixed ? 'url(' + quote + '#' + prefixed + quote + ')' : match;
    })
    .replace(/(\b(?:href|xlink:href)\s*=\s*)(["'])#([^"']+)\2/g, (match, attr: string, quote: string, id: string) => {
      const prefixed = ids.get(id);
      return prefixed ? attr + quote + '#' + prefixed + quote : match;
    });
}
