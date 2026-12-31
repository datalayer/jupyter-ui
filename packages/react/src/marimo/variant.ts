/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The `marimo` variant: cells, outputs and notebooks on a kernel re-run each
 * other through Marimo's dataflow graph, kept in the kernel.
 *
 * @module marimo/variant
 */

import { registerVariant, type VariantDefinition } from '../jupyter/variant';
import { MarimoReactive } from './reactive';

/** The name the variant is registered under. */
export const MARIMO_VARIANT = 'marimo';

const definition: VariantDefinition = {
  reactive: connection => MarimoReactive.for(connection),
};

/**
 * Make `variant="marimo"` known to `Kernel`, `Cell`, `Output` and
 * `Notebook`. Call it once, before the first of them is rendered; calling it
 * again changes nothing. The kernel needs the `marimo` Python package.
 */
export function registerMarimoVariant(): void {
  registerVariant(MARIMO_VARIANT, definition);
}
