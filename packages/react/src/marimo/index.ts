/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Marimo on Jupyter kernels, opt-in: nothing else in the package imports
 * this entry point.
 *
 * - `registerMarimoVariant()` makes `variant="marimo"` known to `Kernel`,
 *   `Cell`, `Output` and `Notebook`: reactive cells through Marimo's
 *   dataflow graph, kept in the kernel.
 * - `MarimoNotebook` is Marimo's own frontend, compiled from
 *   `@marimo-team/frontend`, with Marimo's kernel hosted inside a Jupyter
 *   kernel. Its runtime bundle and stylesheet load when the first one
 *   mounts.
 *
 * @module marimo
 */

export * from './MarimoNotebook';
export * from './kernelPort';
export * from './reactive';
export * from './variant';
