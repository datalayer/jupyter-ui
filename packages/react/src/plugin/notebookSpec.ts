/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A notebook as a file to take away and bring back: its spec.
 *
 * Export writes the notebook as YAML, nbformat as it is
 * (`<name>.notebook.yaml`), or one cell alone (`<name>-cell-<n>.cell.yaml`),
 * the nbformat cell as it is. Import reads a YAML, JSON or `.ipynb` file and
 * says, before anything changes, whether its shape fits the way asked:
 *
 * - `replace`: a notebook, which becomes the whole notebook;
 * - `append-cells`: a notebook, whose cells are added after the last one;
 * - `append-cell`: one cell, as Export writes it, added after the last one.
 *
 * Pure: the view hands it the text and applies what it returns.
 *
 * @module plugin/notebookSpec
 */

import type { ICell, INotebookContent } from '@jupyterlab/nbformat';
import { parse, stringify } from 'yaml';

/** How an imported file is applied to the open notebook. */
export type ImportMode = 'replace' | 'append-cells' | 'append-cell';

/** What an import applies: a whole notebook, or the cells to add after the last one. */
export type ImportPlan =
  | { mode: 'replace'; notebook: INotebookContent }
  | { mode: 'append-cells' | 'append-cell'; cells: ICell[] };

const CELL_TYPES = ['code', 'markdown', 'raw'] as const;

/** The notebook's name in a file name: its path's last part, without `.ipynb`. */
export const specBaseName = (name: string): string => {
  const last = name.split('/').at(-1)?.trim() || 'notebook';
  return last.replace(/\.ipynb$/i, '') || 'notebook';
};

/** The file a whole notebook exports to. */
export const notebookSpecFileName = (name: string): string =>
  `${specBaseName(name)}.notebook.yaml`;

/** The file one cell exports to: its number counts from 1. */
export const cellSpecFileName = (name: string, index: number): string =>
  `${specBaseName(name)}-cell-${index + 1}.cell.yaml`;

/** The whole notebook, as YAML. */
export const notebookToYaml = (notebook: INotebookContent): string =>
  stringify(notebook);

/** One cell, as YAML: the nbformat cell as it is. */
export const cellToYaml = (cell: ICell): string => stringify(cell);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isSource = (value: unknown): value is string | string[] =>
  typeof value === 'string' ||
  (Array.isArray(value) && value.every(line => typeof line === 'string'));

/** Why a value is not an nbformat cell, or nothing when it is one. */
const cellProblem = (value: unknown, where: string): string | undefined => {
  if (!isRecord(value)) {
    return `${where} is not a cell.`;
  }
  if (!CELL_TYPES.includes(value.cell_type as (typeof CELL_TYPES)[number])) {
    return `${where} has no cell_type code, markdown or raw.`;
  }
  if (!isSource(value.source)) {
    return `${where} has no source: a text, or a list of lines.`;
  }
  if (value.metadata !== undefined && !isRecord(value.metadata)) {
    return `${where} has metadata that is not a mapping.`;
  }
  if (value.cell_type === 'code' && value.outputs !== undefined) {
    if (!Array.isArray(value.outputs) || !value.outputs.every(isRecord)) {
      return `${where} has outputs that are not a list of outputs.`;
    }
  }
  return undefined;
};

/** A cell as nbformat holds it: metadata always, a code cell's outputs and count always. */
const normalCell = (value: Record<string, unknown>): ICell => {
  const cell: Record<string, unknown> = {
    ...value,
    metadata: value.metadata ?? {},
  };
  if (value.cell_type === 'code') {
    cell.outputs = value.outputs ?? [];
    cell.execution_count =
      typeof value.execution_count === 'number' ? value.execution_count : null;
  }
  return cell as unknown as ICell;
};

/** An added cell, without its id: the notebook gives it one of its own, so no two cells share one. */
const addedCell = (cell: ICell): ICell => {
  const added = { ...cell } as Record<string, unknown>;
  delete added.id;
  return added as unknown as ICell;
};

/** What a file holds: a notebook, a cell, or neither (with why). */
type Shape =
  | { kind: 'notebook'; notebook: INotebookContent }
  | { kind: 'cell'; cell: ICell }
  | { kind: 'neither'; why: string };

const shapeOf = (value: unknown): Shape => {
  if (!isRecord(value)) {
    return { kind: 'neither', why: 'It holds no notebook and no cell.' };
  }
  if ('cells' in value || 'nbformat' in value) {
    if (!Array.isArray(value.cells)) {
      return { kind: 'neither', why: 'Its cells are not a list.' };
    }
    if (value.nbformat !== 4) {
      return {
        kind: 'neither',
        why: 'It is not an nbformat 4 notebook (nbformat: 4).',
      };
    }
    if (value.metadata !== undefined && !isRecord(value.metadata)) {
      return { kind: 'neither', why: 'Its metadata is not a mapping.' };
    }
    for (const [index, cell] of value.cells.entries()) {
      const problem = cellProblem(cell, `Its cell ${index + 1}`);
      if (problem) {
        return { kind: 'neither', why: problem };
      }
    }
    return {
      kind: 'notebook',
      notebook: {
        ...value,
        metadata: (value.metadata ?? {}) as INotebookContent['metadata'],
        nbformat: 4,
        nbformat_minor:
          typeof value.nbformat_minor === 'number' ? value.nbformat_minor : 5,
        cells: (value.cells as Record<string, unknown>[]).map(normalCell),
      } as INotebookContent,
    };
  }
  if ('cell_type' in value) {
    const problem = cellProblem(value, 'Its cell');
    return problem
      ? { kind: 'neither', why: problem }
      : { kind: 'cell', cell: normalCell(value) };
  }
  return {
    kind: 'neither',
    why: 'It holds no notebook (cells and nbformat) and no cell (cell_type and source).',
  };
};

/**
 * The value a file holds: JSON for `.ipynb` and `.json`, YAML for `.yaml`
 * and `.yml`. Throws a sentence for another kind of file, or text that does
 * not read.
 */
export const readSpecFile = (text: string, fileName: string): unknown => {
  const lower = fileName.toLowerCase();
  const json = lower.endsWith('.ipynb') || lower.endsWith('.json');
  const yaml = lower.endsWith('.yaml') || lower.endsWith('.yml');
  if (!json && !yaml) {
    throw new Error(
      `${fileName} is not a notebook file: import a .yaml, .yml, .json or .ipynb file.`
    );
  }
  try {
    return json ? JSON.parse(text) : parse(text);
  } catch (error) {
    throw new Error(
      `${fileName} does not read as ${json ? 'JSON' : 'YAML'}: ${(error as Error).message}`,
      { cause: error }
    );
  }
};

/**
 * What importing a file's value the way asked would apply, once its shape is
 * checked. Throws a sentence saying why when it does not fit that way.
 */
export const planImport = (
  value: unknown,
  mode: ImportMode,
  fileName: string
): ImportPlan => {
  const shape = shapeOf(value);
  if (shape.kind === 'neither') {
    throw new Error(`${fileName} cannot be imported: ${shape.why}`);
  }
  if (mode === 'append-cell') {
    if (shape.kind !== 'cell') {
      throw new Error(
        `${fileName} is a whole notebook, not one cell: import it, or add its cells.`
      );
    }
    return { mode, cells: [addedCell(shape.cell)] };
  }
  if (shape.kind !== 'notebook') {
    throw new Error(
      `${fileName} holds one cell, not a notebook: add it with "Add a cell".`
    );
  }
  if (mode === 'replace') {
    return { mode, notebook: shape.notebook };
  }
  if (shape.notebook.cells.length === 0) {
    throw new Error(`${fileName} is a notebook with no cell: nothing to add.`);
  }
  return { mode, cells: shape.notebook.cells.map(addedCell) };
};
