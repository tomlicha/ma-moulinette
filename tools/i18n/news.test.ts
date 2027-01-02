import { describe, expect, it } from 'vitest';
import { plainNewsTexts } from './news.ts';

const IMPORT = "import { tr } from '../../../shared/i18n/tr';\n";
const entry = (body: string) => `${IMPORT}export default { kind: 'new', ${body}, icon: 'home' };`;

describe('plainNewsTexts', () => {
  it('ne trouve rien quand le titre, le texte et le bouton passent par tr', () => {
    expect(plainNewsTexts(entry("title: tr('Un titre'), text: tr('Un texte'), target: { view: 'accueil', label: tr('Essayer') }"), 'a.ts')).toEqual([]);
  });

  it('relève chaque texte écrit sans tr, même sans accent', () => {
    expect(plainNewsTexts(entry("title: 'Pause', text: tr('Un texte'), target: { view: 'accueil', label: 'Voir' }"), 'a.ts')).toEqual(['title', 'label']);
  });

  it('ne se contente pas d’une autre fonction nommée tr', () => {
    expect(plainNewsTexts("const tr = (s: string) => s; export default { title: tr('Pause'), text: tr('x') };", 'a.ts')).toEqual(['title', 'text']);
  });
});
