/** Les textes à traduire écrits dans le code : le premier argument de `tr`, les deux formes de `trn` (src/shared/i18n/tr.ts). */
import ts from 'typescript';

export interface CodeKeys {
  keys: string[];
  /** Appels dont le texte n'est pas écrit en toutes lettres (« fichier:ligne appel ») : ils échapperaient à la traduction. */
  unreadable: string[];
}

export function keysIn(source: string, fileName: string): CodeKeys {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const names = new Map<string, 'tr' | 'trn'>();
  for (const st of file.statements) {
    if (!ts.isImportDeclaration(st) || !/(^|\/)(i18n\/)?tr(\.ts)?$/.test((st.moduleSpecifier as ts.StringLiteral).text)) continue;
    const bindings = st.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const e of bindings.elements) {
        const imported = (e.propertyName ?? e.name).text;
        if (imported === 'tr' || imported === 'trn') names.set(e.name.text, imported);
      }
    }
  }
  const got: CodeKeys = { keys: [], unreadable: [] };
  const visit = (node: ts.Node) => {
    const fn = ts.isCallExpression(node) && ts.isIdentifier(node.expression) ? names.get(node.expression.text) : undefined;
    if (fn) {
      const call = node as ts.CallExpression;
      const texts = fn === 'tr' ? call.arguments.slice(0, 1) : call.arguments.slice(1, 3);
      if (texts.length && texts.every((t) => ts.isStringLiteral(t) || ts.isNoSubstitutionTemplateLiteral(t))) {
        got.keys.push(...texts.map((t) => (t as ts.StringLiteral).text));
      } else got.unreadable.push(`${fileName}:${file.getLineAndCharacterOfPosition(call.getStart()).line + 1} ${call.getText()}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return got;
}
