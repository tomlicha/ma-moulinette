/**
 * Les textes d'une entrée « Nouveautés » qui ne passent pas par `tr` : ils resteraient en français dans les autres langues,
 * et un titre sans accent échapperait à la recherche de français (french.ts).
 */
import ts from 'typescript';
import { keysIn } from './keys.ts';

const SHOWN = new Set(['title', 'text', 'label']);

export function plainNewsTexts(source: string, fileName: string): string[] {
  const translated = new Set(keysIn(source, fileName).keys);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && SHOWN.has(node.name.text)) {
      const value = node.initializer;
      const first = ts.isCallExpression(value) ? value.arguments[0] : undefined;
      if (!first || !ts.isStringLiteralLike(first) || !translated.has(first.text)) found.push(node.name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true));
  return found;
}
