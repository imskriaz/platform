import ts from 'typescript';

export function extractMessages(file, source) {
  const messages = new Set();
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false, scriptKind(file));
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      if (name === '__' || name === 'translate') {
        collectStrings(node.arguments[0], messages);
        collectObjectPropertyStrings(node.arguments[2], 'plural', messages);
      }
      if (name === 'gettext') collectStrings(node.arguments[node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]) ? 0 : 1], messages);
      if (name === 'ngettext') {
        const offset = node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]) ? 0 : 1;
        collectStrings(node.arguments[offset], messages);
        collectStrings(node.arguments[offset + 1], messages);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  return [...messages];
}
function collectStrings(node, messages) {
  if (!node) return;
  if (ts.isStringLiteralLike(node)) {
    if (node.text && !node.text.includes('${')) messages.add(node.text);
    return;
  }
  if (ts.isParenthesizedExpression(node)) {
    collectStrings(node.expression, messages);
    return;
  }
  if (ts.isConditionalExpression(node)) {
    collectStrings(node.whenTrue, messages);
    collectStrings(node.whenFalse, messages);
  }
}
function collectObjectPropertyStrings(node, property, messages) {
  if (!node || !ts.isObjectLiteralExpression(node)) return;
  for (const member of node.properties) {
    if (!ts.isPropertyAssignment(member)) continue;
    const name = ts.isIdentifier(member.name) || ts.isStringLiteral(member.name) ? member.name.text : undefined;
    if (name === property) collectStrings(member.initializer, messages);
  }
}
function scriptKind(file) {
  if (/\.tsx$/iu.test(file)) return ts.ScriptKind.TSX;
  if (/\.jsx$/iu.test(file)) return ts.ScriptKind.JSX;
  if (/\.[cm]?ts$/iu.test(file)) return ts.ScriptKind.TS;
  return ts.ScriptKind.JS;
}
