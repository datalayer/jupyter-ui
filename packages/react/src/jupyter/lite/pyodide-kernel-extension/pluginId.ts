/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The id of the Pyodide kernel plugin: the key of its settings in the
 * page's `litePluginSettings`.
 */
export const PYODIDE_KERNEL_PLUGIN_ID =
  '@datalayer/jupyter-react/pyodide-kernel-extension:kernel';

/**
 * The page's settings of the Pyodide kernel with the given packages added
 * to those it loads at boot. The kernel plugin reads them when it is
 * activated.
 */
export const withPyodidePackages = (
  litePluginSettings: string,
  packages: readonly string[]
): string => {
  const settings = JSON.parse(litePluginSettings || '{}');
  const kernel = settings[PYODIDE_KERNEL_PLUGIN_ID] ?? {};
  const loadPyodideOptions = kernel.loadPyodideOptions ?? {};
  const loaded: string[] = loadPyodideOptions.packages ?? [];
  return JSON.stringify({
    ...settings,
    [PYODIDE_KERNEL_PLUGIN_ID]: {
      ...kernel,
      loadPyodideOptions: {
        ...loadPyodideOptions,
        packages: [
          ...loaded,
          ...packages.filter(name => !loaded.includes(name)),
        ],
      },
    },
  });
};
