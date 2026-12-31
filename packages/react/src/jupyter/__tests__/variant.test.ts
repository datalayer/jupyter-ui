/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Variants are known by registration: the default has no reactive graph, a
 * name nobody registered is refused at once, and a registered one answers
 * with its graph for a kernel connection.
 */

import { describe, expect, it } from '@jest/globals';
import type { Kernel as JupyterKernel } from '@jupyterlab/services';
import {
  DEFAULT_VARIANT,
  assertVariant,
  isReactiveVariant,
  reactiveGraph,
  registerVariant,
  registeredVariants,
  type IReactiveGraph,
  type VariantDefinition,
} from '../variant';

const connection = {} as JupyterKernel.IKernelConnection;

const graph: IReactiveGraph = {
  reacting: false,
  register: async cell => ({ cell }),
  remove: async () => undefined,
  bindRunner: () => undefined,
  unbindRunner: () => undefined,
  react: async () => [],
};

describe('variants', () => {
  it('knows only the default until one is registered', () => {
    expect(DEFAULT_VARIANT).toBe('jupyter');
    expect(registeredVariants()).toEqual([]);
    expect(isReactiveVariant()).toBe(false);
    expect(isReactiveVariant('jupyter')).toBe(false);
    expect(reactiveGraph(undefined, connection)).toBeUndefined();
    expect(reactiveGraph('jupyter', connection)).toBeUndefined();
  });

  it('refuses a variant nobody registered', () => {
    expect(() => assertVariant('reactive-test')).toThrow(
      'The variant "reactive-test" is not registered'
    );
    expect(() => isReactiveVariant('reactive-test')).toThrow(/not registered/);
    expect(() => reactiveGraph('reactive-test', connection)).toThrow(
      /not registered/
    );
  });

  it('gives a registered variant its graph', () => {
    const asked: unknown[] = [];
    const definition: VariantDefinition = {
      reactive: c => {
        asked.push(c);
        return graph;
      },
    };
    registerVariant('reactive-test', definition);
    registerVariant('reactive-test', definition);
    expect(registeredVariants()).toEqual(['reactive-test']);
    expect(isReactiveVariant('reactive-test')).toBe(true);
    expect(reactiveGraph('reactive-test', connection)).toBe(graph);
    expect(asked).toEqual([connection]);
  });

  it('refuses the default name and a taken name', () => {
    expect(() => registerVariant('jupyter', { reactive: () => graph })).toThrow(
      'default variant'
    );
    expect(() =>
      registerVariant('reactive-test', { reactive: () => graph })
    ).toThrow('already registered');
  });
});
