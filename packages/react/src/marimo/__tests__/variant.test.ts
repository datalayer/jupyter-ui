/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * `marimo` is a variant only once `registerMarimoVariant` was called; its
 * graph is then the kernel connection's `MarimoReactive`.
 */

import { describe, expect, it } from '@jest/globals';
import type { Kernel as JupyterKernel } from '@jupyterlab/services';
import {
  assertVariant,
  reactiveGraph,
  registeredVariants,
} from '../../jupyter/variant';
import { MarimoReactive } from '../reactive';
import { MARIMO_VARIANT, registerMarimoVariant } from '../variant';

const connection = {} as JupyterKernel.IKernelConnection;

describe('the marimo variant', () => {
  it('is refused until it is registered', () => {
    expect(registeredVariants()).toEqual([]);
    expect(() => assertVariant(MARIMO_VARIANT)).toThrow(/not registered/);
    expect(MarimoReactive.has(connection)).toBe(false);
  });

  it('answers with the connection graph once registered, however often', () => {
    registerMarimoVariant();
    registerMarimoVariant();
    expect(registeredVariants()).toEqual(['marimo']);
    const graph = reactiveGraph(MARIMO_VARIANT, connection);
    expect(graph).toBe(MarimoReactive.for(connection));
    expect(reactiveGraph(MARIMO_VARIANT, connection)).toBe(graph);
  });
});
