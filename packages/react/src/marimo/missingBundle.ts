/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Stands in for `./bundle/index` when the marimo runtime bundle is not built
 * (the default builds leave marimo out): a marimo notebook opened then fails
 * with this error. `npm run build:marimo` (or `npm run build:lib:marimo`)
 * builds the bundle.
 */
function missing(): never {
  throw new Error(
    'The marimo runtime bundle is not built: run `npm run build:marimo` in packages/react.'
  );
}

missing();

export {};
