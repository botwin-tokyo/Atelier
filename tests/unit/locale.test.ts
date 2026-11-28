import { expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { japanese } from '../../src/i18n/ja'
import ts from 'typescript'
it('provides Japanese for static interface translation keys', () => {
  const missing = new Set<string>()
  for (const path of readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((p) =>
    p.endsWith('.tsx'),
  )) {
    const ast = ts.createSourceFile(
      path,
      readFileSync('src/' + path, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    )
    function visit(n: ts.Node) {
      if (
        ts.isCallExpression(n) &&
        n.expression.getText(ast) === 't' &&
        n.arguments[0] &&
        ts.isStringLiteral(n.arguments[0])
      ) {
        const key = n.arguments[0].text
        if (!japanese[key]) missing.add(key)
      }
      ts.forEachChild(n, visit)
    }
    visit(ast)
  }
  expect([...missing].sort()).toEqual([])
})
