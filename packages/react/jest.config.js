/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/*
 * How this package's tests run.
 *
 * They are mostly about the platform-agnostic half of the package — schemas,
 * operations, formatting — which has to work where there is no page, so Node
 * is the default environment. A test that needs a browser says so at the top
 * of the file with `@jest-environment jsdom`, and `jest.setup.js` fills in
 * the DOM APIs Lumino and CodeMirror reach for at import time.
 *
 * `ts-jest` compiles from `src`, so a test reads the source rather than a
 * build. `isolatedModules` because nothing here needs cross-file type
 * information at transform time, and it is much faster.
 */
const esModules = [
  '@codemirror',
  // The room client and the notebook model, ESM packages: installed from
  // npm (CI) they are in node_modules; a workspace links them out of it.
  '@datalayer/loro\\-sync',
  '@datalayer/nbmodel',
  // The tools machinery, an ESM package (6 November 2026).
  '@datalayer/reactor',
  '@toon-format',
  '@jupyterlab',
  '@jupyter',
  // Reached through @jupyterlab/ui-components' form controls, which anything
  // touching the notebook stack pulls in transitively.
  '@microsoft',
  'exenv-es6',
  // sanitize-html's parser and what it parses with, ESM only since
  // htmlparser2 12: @jupyterlab/apputils reaches them through its sanitizer.
  'dom\\-serializer',
  'domelementtype',
  'domhandler',
  'domutils',
  'entities',
  'htmlparser2',
  // Named too, for where they are installed under it: a path is left alone
  // as soon as one of its node_modules holds a package that is not listed.
  'sanitize\\-html',
  'lib0',
  'nanoid',
  'vscode\\-ws\\-jsonrpc',
  'y\\-protocols',
  'y\\-websocket',
  // Its browser entry, which jsdom resolves, is ESM.
  'yaml',
  'yjs',
].join('|');

const fs = require('fs');
const path = require('path');

/*
 * The reactor exports for `import` only; Jest resolves for `require`, so its
 * entries are mapped to its built lib, found up the tree (the workspace root's
 * node_modules here, the repository's in CI).
 */
const reactorLib = (() => {
  let dir = __dirname;
  for (;;) {
    const candidate = path.join(
      dir,
      'node_modules',
      '@datalayer',
      'reactor',
      'lib'
    );
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error('@datalayer/reactor is not installed');
    }
    dir = parent;
  }
})();

/*
 * In a checkout that has loro-sync or nbmodel beside this repository and not
 * built, their entries are read from their sources.
 */
const loroSync = path.resolve(__dirname, '../../../../loro/sync');
const loroSyncSources =
  fs.existsSync(path.join(loroSync, 'src/jupyter/index.ts')) &&
  !fs.existsSync(path.join(loroSync, 'lib/jupyter/index.js'))
    ? {
        '^@datalayer/loro-sync/jupyter$': `${loroSync}/src/jupyter/index.ts`,
      }
    : {};
const nbmodel = path.resolve(__dirname, '../../../nbmodel');
const nbmodelSources =
  fs.existsSync(path.join(nbmodel, 'src/index.ts')) &&
  !fs.existsSync(path.join(nbmodel, 'lib/index.js'))
    ? {
        '^@datalayer/nbmodel$': `${nbmodel}/src/index.ts`,
        '^@datalayer/nbmodel/jupyter$': `${nbmodel}/src/jupyter/index.ts`,
      }
    : {};

module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/**/__tests__/**/*.test.ts?(x)'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          isolatedModules: true,
          module: 'commonjs',
          target: 'es2020',
          jsx: 'react-jsx',
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
          skipLibCheck: true,
        },
      },
    ],
    /*
     * The packages above ship ESM only. Jest loads CommonJS, so they have to
     * be transformed rather than ignored — and that needs a transform that
     * matches `.mjs` as well as `.js`, or the file is handed to Node verbatim
     * and dies on its first `export`.
     */
    '^.+\\.m?jsx?$': [
      'babel-jest',
      { presets: [['@babel/preset-env', { targets: { node: 'current' } }]] },
    ],
  },
  transformIgnorePatterns: [`/node_modules/(?!${esModules}).+`],
  // Applied to every test; a no-op for the ones that run in Node.
  setupFiles: ['<rootDir>/jest.setup.js'],
  // Stylesheets and binary assets are not what any of these tests are about.
  moduleNameMapper: {
    ...loroSyncSources,
    ...nbmodelSources,
    // The browser build of loro-crdt, which jsdom resolves, is an ES module
    // that loads its wasm: the Node build is the same library.
    '^loro-crdt$': require.resolve('loro-crdt/nodejs/index.js'),
    '^@datalayer/reactor/tools$': path.join(reactorLib, 'tools', 'index.js'),
    '^@datalayer/reactor$': path.join(reactorLib, 'index.js'),
    '\\.(css|less|sass|scss)$': 'identity-obj-proxy',
    '\\.(gif|ttf|eot|woff2?|png|jpe?g|svg)$':
      '@jupyterlab/testing/lib/jest-file-mock.js',
  },
};
