/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Stand-ins for the marimo runtime bundle, which the default builds leave
 * out (`npm run build:marimo` builds it). Where `bundle/index.js` is absent,
 * in `src/marimo/bundle/` (for the dev servers and the examples' bundlers)
 * and in `lib/marimo/bundle/` when `lib/` exists (what the package ships),
 * it writes an `index.js` that fails, saying how to build the bundle, and an
 * empty `marimo.css`: `@datalayer/jupyter-react/marimo` then resolves (its
 * reactive variant needs no bundle), and a `MarimoNotebook` opened fails
 * with that message. A built bundle is never overwritten.
 *
 *   node marimo/standins.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const INDEX = `/* A stand-in: the marimo runtime bundle is not built (marimo/standins.mjs). */
throw new Error(
  'MarimoNotebook needs the Marimo runtime bundle, which this build of @datalayer/jupyter-react leaves out: build the package from the jupyter-ui repository with \`npm run build:lib:marimo\` in packages/react.'
);
`;
const CSS = '/* A stand-in: the marimo runtime bundle is not built (marimo/standins.mjs). */\n';

const targets = [path.join(pkg, 'src', 'marimo', 'bundle')];
if (fs.existsSync(path.join(pkg, 'lib'))) {
  targets.push(path.join(pkg, 'lib', 'marimo', 'bundle'));
}

for (const dir of targets) {
  if (fs.existsSync(path.join(dir, 'index.js'))) {
    continue;
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.js'), INDEX);
  fs.writeFileSync(path.join(dir, 'marimo.css'), CSS);
  console.log(`marimo: stand-ins written in ${path.relative(pkg, dir)}`);
}
