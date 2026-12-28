/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import {
  PYODIDE_KERNEL_PLUGIN_ID,
  withPyodidePackages,
} from '../lite/pyodide-kernel-extension/pluginId';

describe('the packages the Pyodide kernel loads at boot', () => {
  const packagesOf = (settings: string): string[] =>
    JSON.parse(settings)[PYODIDE_KERNEL_PLUGIN_ID].loadPyodideOptions.packages;

  it('are set on a page that has no settings of the kernel', () => {
    expect(packagesOf(withPyodidePackages('', ['numpy']))).toEqual(['numpy']);
  });

  it('are added to those already asked for, once each, the other settings kept', () => {
    const before = JSON.stringify({
      other: { kept: true },
      [PYODIDE_KERNEL_PLUGIN_ID]: {
        pyodideUrl: 'https://example.test/pyodide.mjs',
        loadPyodideOptions: {
          packages: ['micropip'],
          lockFileURL: 'lock.json',
        },
      },
    });
    const after = JSON.parse(
      withPyodidePackages(before, ['numpy', 'micropip'])
    );
    expect(after.other).toEqual({ kept: true });
    expect(after[PYODIDE_KERNEL_PLUGIN_ID]).toEqual({
      pyodideUrl: 'https://example.test/pyodide.mjs',
      loadPyodideOptions: {
        packages: ['micropip', 'numpy'],
        lockFileURL: 'lock.json',
      },
    });
  });
});
