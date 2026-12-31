/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Marimo is opt-in: only `@datalayer/jupyter-react/marimo` reaches it.
 *
 * Every other entry point of `package.json` is walked through its imports
 * and re-exports, the ones a bundler follows (type-only ones are erased) and
 * the dynamic ones too: no module on the way is Marimo's, names Marimo, or
 * imports a Marimo package. The Marimo entry point itself loads its runtime
 * bundle and stylesheet with a dynamic import only.
 */

import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

const pkgDir = path.resolve(__dirname, '..', '..');
const src = path.join(pkgDir, 'src');
const pkg = JSON.parse(
  fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')
) as {
  exports: Record<string, string | { import?: string }>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

const MARIMO = /marimo/i;
const MARIMO_ENTRY = './marimo';

function resolveFile(from: string, spec: string): string | undefined {
  const base = path.resolve(path.dirname(from), spec);
  return [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ].find(file => fs.existsSync(file) && fs.statSync(file).isFile());
}

type Imports = { static: string[]; dynamic: string[] };

/** What a module imports: statically (types left out), and dynamically. */
function importsOf(file: string): Imports {
  const found: Imports = { static: [], dynamic: [] };
  if (!/\.tsx?$/.test(file)) {
    return found;
  }
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true
  );
  for (const statement of source.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      !statement.importClause?.isTypeOnly
    ) {
      found.static.push((statement.moduleSpecifier as ts.StringLiteral).text);
    }
    if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier &&
      !statement.isTypeOnly
    ) {
      found.static.push((statement.moduleSpecifier as ts.StringLiteral).text);
    }
  }
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      found.dynamic.push((node.arguments[0] as ts.StringLiteralLike).text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The modules and packages an entry reaches; `dynamic` follows `import()` too. */
function reach(entry: string, dynamic: boolean) {
  const files = new Set<string>();
  const packages = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const file = stack.pop() as string;
    if (files.has(file)) {
      continue;
    }
    files.add(file);
    const found = importsOf(file);
    for (const spec of dynamic
      ? [...found.static, ...found.dynamic]
      : found.static) {
      if (spec.startsWith('.')) {
        const resolved = resolveFile(file, spec);
        if (resolved) {
          stack.push(resolved);
        }
      } else {
        packages.add(spec);
      }
    }
  }
  return { files, packages };
}

const entries = Object.entries(pkg.exports)
  .filter(
    (entry): entry is [string, { import: string }] =>
      typeof entry[1] === 'object' && !!entry[1].import
  )
  .map(([name, target]) => {
    const relative = target.import
      .replace(/^\.\/lib\//, './')
      .replace(/\.js$/, '');
    return { name, file: resolveFile(path.join(src, 'index.ts'), relative) };
  });

describe('Marimo is opt-in', () => {
  it('finds every entry point of package.json in the sources', () => {
    expect(entries.length).toBeGreaterThan(10);
    expect(entries.filter(entry => !entry.file).map(e => e.name)).toEqual([]);
    expect(entries.map(entry => entry.name)).toContain(MARIMO_ENTRY);
  });

  it.each(
    entries
      .filter(entry => entry.name !== MARIMO_ENTRY)
      .map(entry => [entry.name, entry.file as string])
  )('%s reaches no Marimo module, word or package', (_name, file) => {
    const { files, packages } = reach(file, true);
    const relative = Array.from(files, f => path.relative(src, f));
    expect(relative.filter(f => MARIMO.test(f))).toEqual([]);
    expect(Array.from(packages).filter(p => MARIMO.test(p))).toEqual([]);
    expect(
      relative.filter(
        f =>
          /\.tsx?$/.test(f) &&
          MARIMO.test(fs.readFileSync(path.join(src, f), 'utf8'))
      )
    ).toEqual([]);
  });

  it('the Marimo entry loads its runtime bundle and stylesheet on demand only', () => {
    const entry = entries.find(e => e.name === MARIMO_ENTRY)?.file as string;
    const eager = Array.from(reach(entry, false).files, f =>
      path.relative(src, f)
    );
    expect(eager).toContain(path.join('marimo', 'reactive.ts'));
    expect(eager.filter(f => f.includes('bundle'))).toEqual([]);
    expect(eager.filter(f => f.endsWith('.css'))).toEqual([]);
    const notebook = importsOf(path.join(src, 'marimo', 'MarimoNotebook.tsx'));
    expect(notebook.dynamic.sort()).toEqual([
      './bundle/index',
      './bundle/marimo.css',
    ]);
  });

  it('without the runtime bundle, MarimoNotebook says every step that brings it, as the docs do', () => {
    const standins = fs.readFileSync(
      path.join(pkgDir, 'marimo', 'standins.mjs'),
      'utf8'
    );
    const docs = fs.readFileSync(
      path.resolve(
        pkgDir,
        '..',
        '..',
        'docs',
        'docs',
        'components',
        'marimo',
        'index.mdx'
      ),
      'utf8'
    );
    // The stand-in throws the message, whole.
    expect(standins).toContain(
      'throw new Error(${JSON.stringify(MISSING_BUNDLE)});'
    );
    for (const step of [
      'published without',
      'git clone https://github.com/datalayer/jupyter-ui',
      'git checkout v',
      'npm install',
      'npm run build:lib:marimo',
      'lib/marimo/bundle',
      'node_modules/@datalayer/jupyter-react/lib/marimo/bundle',
    ]) {
      expect(standins).toContain(step);
    }
    for (const step of [
      'without',
      'git clone https://github.com/datalayer/jupyter-ui',
      'git checkout v',
      'npm install',
      'npm run build:lib:marimo',
      'node_modules/@datalayer/jupyter-react/lib/marimo/bundle',
    ]) {
      expect(docs).toContain(step);
    }
    // The command the message names exists.
    expect(
      (pkg as unknown as { scripts: Record<string, string> }).scripts[
        'build:lib:marimo'
      ]
    ).toContain('build:marimo');
  });

  it('no dependency of the package is a Marimo one', () => {
    const names = [
      ...Object.keys(pkg.dependencies),
      ...Object.keys(pkg.devDependencies),
      ...Object.keys(pkg.peerDependencies ?? {}),
      ...Object.keys(pkg.optionalDependencies ?? {}),
    ];
    expect(names.filter(name => MARIMO.test(name))).toEqual([]);
  });
});
