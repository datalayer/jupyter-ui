/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The places the examples run code, as the example picker lists them.
 *
 * The Jupyter server that was hosted on core1 stays in the list, disabled: it
 * is shown, it cannot be selected, and nothing connects to it.
 */

import { DISABLED_CORE1_JUPYTER_SERVER_URL } from '../jupyter/JupyterDefaults';

export type ExecutionTargetId = 'pyodide' | 'local-server' | 'core1-server';

export type ExecutionTarget = {
  id: ExecutionTargetId;
  label: string;
  description: string;
  /**
   * A disabled target is listed and can not be selected.
   */
  disabled: boolean;
};

/**
 * The local Jupyter server of the examples (`npm run jupyter:server`), as the
 * example pages name it in their `jupyter-config-data`.
 */
export const LOCAL_JUPYTER_SERVER_URL =
  'http://localhost:8686/api/jupyter-server';

export const DISABLED_LABEL = 'Disabled';

export const EXECUTION_TARGETS: ReadonlyArray<ExecutionTarget> = [
  {
    id: 'pyodide',
    label: 'Pyodide',
    description: 'In the browser',
    disabled: false,
  },
  {
    id: 'local-server',
    label: 'Local Jupyter server',
    description: LOCAL_JUPYTER_SERVER_URL,
    disabled: false,
  },
  {
    id: 'core1-server',
    label: 'Jupyter server on core1',
    description: `${DISABLED_LABEL} · ${DISABLED_CORE1_JUPYTER_SERVER_URL}`,
    disabled: true,
  },
];

/**
 * The target after somebody asks for one: the one asked, unless it is unknown
 * or disabled, in which case the current one stays.
 */
export const selectExecutionTarget = (
  current: ExecutionTargetId,
  requested: string
): ExecutionTargetId => {
  const target = EXECUTION_TARGETS.find(({ id }) => id === requested);
  return target && !target.disabled ? target.id : current;
};

const NO_KERNEL = /Less$|Serverless|Skeleton|^Lumino$|^JupyterLabTheme$/;

/**
 * Where an example runs its code, by its module name; `undefined` for an
 * example that runs none, which every target lists.
 */
export const executionTargetOfExample = (
  path: string
): ExecutionTargetId | undefined => {
  if (NO_KERNEL.test(path)) {
    return undefined;
  }
  return /Lite|Pyodide/.test(path) ? 'pyodide' : 'local-server';
};
