/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { describe, it, expect } from '@jest/globals';
import { DISABLED_CORE1_JUPYTER_SERVER_URL } from '../../jupyter/JupyterDefaults';
import {
  DISABLED_LABEL,
  EXECUTION_TARGETS,
  executionTargetOfExample,
  selectExecutionTarget,
} from '../executionTargets';

describe('the places the examples run code', () => {
  it('lists Pyodide, the local server, and core1 last', () => {
    expect(EXECUTION_TARGETS.map(({ id }) => id)).toEqual([
      'pyodide',
      'local-server',
      'core1-server',
    ]);
  });

  it('keeps the core1 Jupyter server listed, disabled and said so', () => {
    const core1 = EXECUTION_TARGETS.find(({ id }) => id === 'core1-server');
    expect(core1?.disabled).toBe(true);
    expect(core1?.description).toContain(DISABLED_LABEL);
    expect(core1?.description).toContain(DISABLED_CORE1_JUPYTER_SERVER_URL);
  });

  it('disables nothing else', () => {
    expect(
      EXECUTION_TARGETS.filter(({ disabled }) => disabled).map(({ id }) => id)
    ).toEqual(['core1-server']);
  });

  it('does not select the disabled core1 entry', () => {
    expect(selectExecutionTarget('pyodide', 'core1-server')).toBe('pyodide');
    expect(selectExecutionTarget('local-server', 'core1-server')).toBe(
      'local-server'
    );
  });

  it('selects an enabled entry, and ignores an unknown one', () => {
    expect(selectExecutionTarget('pyodide', 'local-server')).toBe(
      'local-server'
    );
    expect(selectExecutionTarget('local-server', 'pyodide')).toBe('pyodide');
    expect(selectExecutionTarget('pyodide', 'elsewhere')).toBe('pyodide');
  });

  it('places no example on core1', () => {
    expect(executionTargetOfExample('CellLite')).toBe('pyodide');
    expect(executionTargetOfExample('KernelVariablesPyodide')).toBe('pyodide');
    expect(executionTargetOfExample('NotebookLocalServer')).toBe(
      'local-server'
    );
    expect(executionTargetOfExample('Notebook')).toBe('local-server');
    expect(executionTargetOfExample('NotebookLess')).toBeUndefined();
  });
});
