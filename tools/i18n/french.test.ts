import { describe, expect, it } from 'vitest';
import { frenchOutsideTr, textsOutsideTr, vocabulary } from './french.ts';

const IMPORT = "import { tr, trn } from '../shared/i18n/tr';\n";
const words = vocabulary({ 'Fermer la porte': 'Close the door', 'Le garage': 'The garage', 'Rouler|verbe': 'Ride', 'sans la figure': 'without it' });
const found = (code: string) => frenchOutsideTr(IMPORT + code, 'a.ts', words);

describe('frenchOutsideTr', () => {
  it('voit un texte français écrit hors de tr', () => {
    expect(found(`el.textContent = 'Séance terminée'; el.title = "l'écran"; b.textContent = 'Fermer';`)).toEqual(['Séance terminée', "l'écran", 'Fermer']);
    expect(found("x = `Plus que ${n} mètres`; y = 'Rouler';")).toEqual(['Plus que {} mètres', 'Rouler']);
  });

  it('laisse les textes passés à tr et à trn, mais pas ceux de leurs valeurs', () => {
    expect(found(`tr('Séance terminée'); trn(n, '{n} séance', '{n} séances'); tr('{who} arrive', { who: 'Léa' });`)).toEqual(['Léa']);
  });

  it('dans du HTML, ne lit que ce que voit le cycliste : le texte et les attributs lus', () => {
    expect(found('el.innerHTML = `<button class="porte fermer" aria-label="Fermer la porte">${tr(\'Séance\')}</button><b>Terminé</b>`;')).toEqual(['Fermer la porte', 'Terminé']);
    expect(found("el.innerHTML = `<p>${ok ? 'Déjà là' : ''}</p>`;")).toEqual(['Déjà là']);
  });

  it('ignore les journaux, les identifiants et l’anglais', () => {
    expect(found(`log('Séance perdue'); w.log(\`Écriture refusée : \${e}\`); console.warn('Échec'); go('#garage'); k = 'porte'; t = 'Close the door'; import x from './séance';`)).toEqual([]);
  });

  it('ignore les journaux passés à un autre nom, le SQL, les polices et les classes CSS', () => {
    expect(found(`this.emit('log', 'Porte fermée'); this.deps.onLog('Porte fermée'); db.prepare('SELECT figure FROM porte'); ctx.font = '700 12px "Barlow Condensed", sans-serif'; el.className = 'figure-porte figure-garage'; q('[data-vue="porte"] .garage');`)).toEqual([]);
    expect(found("openDialog('Porte fermée');")).toEqual(['Porte fermée']);
  });

  it('sait aussi tout relever, français ou non : de quoi voir qu’une exception n’a plus lieu d’être', () => {
    expect(textsOutsideTr(`${IMPORT}a = 'Pause'; tr('Rouler');`, 'a.ts')).toContain('Pause');
  });
});
