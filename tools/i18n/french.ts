/**
 * Les textes français écrits hors de `tr` et de `trn` : ceux-là ne seraient jamais traduits, et rien d'autre ne le verrait.
 * Reconnus à leurs accents, à leur apostrophe, ou à un mot que l'application emploie en français et pas en anglais (le
 * vocabulaire vient d'en.json). Un mot isolé sans accent et jamais traduit nulle part reste invisible.
 */
import ts from 'typescript';
import type { Dictionary } from '../../src/shared/i18n/tr.ts';
import { removeAll } from '../../src/shared/util/remove-all.ts';

const wordsOf = (s: string) => (s.match(/\p{L}{3,}/gu) ?? []).map((w) => w.toLowerCase());

export function vocabulary(en: Dictionary): Set<string> {
  const english = new Set(Object.values(en).flatMap(wordsOf));
  return new Set(Object.keys(en).flatMap((k) => wordsOf(k.split('|', 1)[0]!)).filter((w) => !english.has(w)));
}

const FRENCH_LETTERS = /[àâçéèêëîïôùûœ]|\p{L}’\p{L}|(?<!\p{L})(?:[cdjlmnst]|qu)'\p{L}/iu;

/** Ce qui s'écrit avec des mots français sans en être : requêtes SQL, sélecteurs et listes de classes CSS. */
const CODE_LIKE = /^(SELECT|INSERT|UPDATE|DELETE) |^(?:(?:[.#[]\S*|[a-z0-9]+(?:-[a-z0-9]+)+)(?: |$))+$/;
/** Familles génériques des polices (`sans-serif` contient « sans »). */
const FONT_WORDS = /\b(?:sans-serif|serif|cursive|system-ui)\b/g;

function looksFrench(raw: string, words: ReadonlySet<string>): boolean {
  if (CODE_LIKE.test(raw)) return false;
  const text = raw.replace(FONT_WORDS, '');
  if (FRENCH_LETTERS.test(text)) return true;
  // Sans accent, seul ce qui se lit comme une phrase ou un libellé compte : `garage` ou `#appareils` sont des identifiants.
  return (/\s/.test(text) || /^\p{Lu}\p{Ll}/u.test(text)) && wordsOf(text).some((w) => words.has(w));
}

/** Une valeur `${…}` d'un gabarit, dans le texte recomposé. */
const HOLE = '\u0000';
const READ_ATTRIBUTES = /\s(?:aria-label|title|alt|placeholder)="([^"]*)"/g;

/** Ce qu'un cycliste lirait de ce texte : lui-même, ou pour du HTML, ses textes et ses attributs lus. */
function visible(text: string): string[] {
  const parts = /<\/?[a-zA-Z!]/.test(text)
    ? [...[...text.matchAll(READ_ATTRIBUTES)].map((m) => m[1]!), ...removeAll(text, /<!--[\s\S]*?-->|<style\b[\s\S]*?<\/style>/g).split(/<[^<>]*>?/)]
    : [text];
  return parts.map((p) => p.replaceAll(HOLE, '{}').replace(/\s+/g, ' ').trim()).filter((p) => p.replaceAll('{}', '').trim());
}

const calleeName = (e: ts.Expression) => (ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : '');
/** Les journaux (README, « Journaux d'erreurs à distance ») sont lus par nous, en français : ils ne se traduisent pas. */
function isLog(call: ts.CallExpression): boolean {
  const name = calleeName(call.expression);
  const first = call.arguments[0];
  if (name === 'emit') return !!first && ts.isStringLiteral(first) && first.text === 'log';
  return /^log$|[a-z]Log$/.test(name) || /^console\./.test(call.expression.getText());
}

/** Tout ce que le cycliste pourrait lire et qui n'est ni passé à `tr`, ni écrit dans un journal. */
export function textsOutsideTr(source: string, fileName: string): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const read = (text: string) => found.push(...visible(text));
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isCallExpression(node)) {
      if (isLog(node)) return;
      // Le texte de `tr` et les deux formes de `trn` sont traduits ; les autres arguments (les valeurs) ne le sont pas.
      const name = calleeName(node.expression);
      const translated = name === 'tr' ? [0] : name === 'trn' ? [1, 2] : undefined;
      if (translated) return node.arguments.forEach((a, i) => void (translated.includes(i) || visit(a)));
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return void read(node.text);
    if (ts.isTemplateExpression(node)) {
      read(node.head.text + node.templateSpans.map((s) => HOLE + s.literal.text).join(''));
      return node.templateSpans.forEach((s) => visit(s.expression));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

export const frenchOutsideTr = (source: string, fileName: string, words: ReadonlySet<string>): string[] =>
  textsOutsideTr(source, fileName).filter((t) => looksFrench(t, words));
