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

/**
 * What a `MarimoNotebook` says when the bundle is the stand-in: what is
 * missing, why, and every step that brings it. The Marimo page of the docs
 * gives the same steps.
 */
export const MISSING_BUNDLE = [
  'MarimoNotebook needs the Marimo runtime bundle, and @datalayer/jupyter-react is published without it (about 28 MB). No npm package brings it: it is built from the sources.',
  '1. git clone https://github.com/datalayer/jupyter-ui && cd jupyter-ui && git checkout v<the version of @datalayer/jupyter-react you installed>',
  '2. npm install',
  '3. cd packages/react && npm run build:lib:marimo',
  '4. copy packages/react/lib/marimo/bundle over node_modules/@datalayer/jupyter-react/lib/marimo/bundle in your application (again after each install), and restart your bundler.',
  'The reactive variant (registerMarimoVariant, variant="marimo") needs no bundle.',
  'Docs: https://github.com/datalayer/jupyter-ui/blob/main/docs/docs/components/marimo/index.mdx',
].join('\n');

const INDEX = `/* A stand-in: the marimo runtime bundle is not built (marimo/standins.mjs). */
throw new Error(${JSON.stringify(MISSING_BUNDLE)});
`;
const CSS =
  '/* A stand-in: the marimo runtime bundle is not built (marimo/standins.mjs). */\n';

/** Write the stand-ins where no bundle is. */
export function writeStandins() {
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
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  writeStandins();
}
