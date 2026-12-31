/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A notebook's spec, out and back in: Export writes the notebook, or one
 * cell, as YAML; Import reads YAML, JSON or `.ipynb` and checks the shape
 * fits the way asked (replace, add its cells, add a cell) before anything
 * changes, saying why when it does not.
 */

import { describe, expect, it } from '@jest/globals';
import type { ICell, INotebookContent } from '@jupyterlab/nbformat';
import { parse } from 'yaml';
import {
  cellSpecFileName,
  cellToYaml,
  notebookSpecFileName,
  notebookToYaml,
  planImport,
  readSpecFile,
} from '../notebookSpec';

const NOTEBOOK: INotebookContent = {
  cells: [
    {
      id: 'a1',
      cell_type: 'markdown',
      metadata: {},
      source: '# Sales\n\nBy month.',
    },
    {
      id: 'b2',
      cell_type: 'code',
      metadata: { tags: ['load'] },
      source: ['import pandas as pd\n', 'df = pd.read_csv("x.csv")'],
      outputs: [{ output_type: 'stream', name: 'stdout', text: 'ok\n' }],
      execution_count: 3,
    },
  ],
  metadata: { kernelspec: { name: 'python3', display_name: 'Python 3' } },
  nbformat: 4,
  nbformat_minor: 5,
};

describe('export', () => {
  it('writes the whole notebook as YAML that reads back the same', () => {
    const text = notebookToYaml(NOTEBOOK);
    expect(text).toContain('nbformat: 4');
    expect(text).toContain('cell_type: markdown');
    expect(text.trim().startsWith('{')).toBe(false);
    expect(parse(text)).toEqual(NOTEBOOK);
  });

  it('writes one cell as YAML: the nbformat cell as it is', () => {
    const text = cellToYaml(NOTEBOOK.cells[1]);
    expect(parse(text)).toEqual(NOTEBOOK.cells[1]);
    expect(text).not.toContain('nbformat');
  });

  it('names the files after the notebook, the cell counted from 1', () => {
    expect(notebookSpecFileName('analysis/sales.ipynb')).toBe(
      'sales.notebook.yaml'
    );
    expect(notebookSpecFileName('My notes')).toBe('My notes.notebook.yaml');
    expect(cellSpecFileName('analysis/sales.ipynb', 1)).toBe(
      'sales-cell-2.cell.yaml'
    );
  });
});

describe('reading a file', () => {
  it('reads YAML, JSON and .ipynb', () => {
    expect(
      readSpecFile(notebookToYaml(NOTEBOOK), 'sales.notebook.yaml')
    ).toEqual(NOTEBOOK);
    expect(readSpecFile('a: 1', 'x.yml')).toEqual({ a: 1 });
    expect(readSpecFile(JSON.stringify(NOTEBOOK), 'sales.ipynb')).toEqual(
      NOTEBOOK
    );
    expect(readSpecFile('{"a": 1}', 'x.JSON')).toEqual({ a: 1 });
  });

  it('refuses another kind of file, and text that does not read', () => {
    expect(() => readSpecFile('x', 'notes.txt')).toThrow(
      'notes.txt is not a notebook file: import a .yaml, .yml, .json or .ipynb file.'
    );
    expect(() => readSpecFile('{ nope', 'broken.ipynb')).toThrow(
      /^broken.ipynb does not read as JSON: /
    );
    expect(() => readSpecFile('a: [1, 2', 'broken.yaml')).toThrow(
      /^broken.yaml does not read as YAML: /
    );
  });
});

describe('import, replacing the notebook', () => {
  it('takes a notebook as it is', () => {
    const plan = planImport(
      parse(notebookToYaml(NOTEBOOK)),
      'replace',
      'sales.notebook.yaml'
    );
    expect(plan).toEqual({ mode: 'replace', notebook: NOTEBOOK });
  });

  it('fills what nbformat always has: metadata, outputs, a count', () => {
    const plan = planImport(
      {
        nbformat: 4,
        cells: [
          { cell_type: 'code', source: '1 + 1' },
          { cell_type: 'raw', source: 'raw' },
        ],
      },
      'replace',
      'small.yaml'
    );
    expect(plan).toEqual({
      mode: 'replace',
      notebook: {
        nbformat: 4,
        nbformat_minor: 5,
        metadata: {},
        cells: [
          {
            cell_type: 'code',
            source: '1 + 1',
            metadata: {},
            outputs: [],
            execution_count: null,
          },
          { cell_type: 'raw', source: 'raw', metadata: {} },
        ],
      },
    });
  });

  it('refuses one cell, saying to add it', () => {
    expect(() =>
      planImport(NOTEBOOK.cells[0], 'replace', 'sales-cell-1.cell.yaml')
    ).toThrow(
      'sales-cell-1.cell.yaml holds one cell, not a notebook: add it with "Add a cell".'
    );
  });

  it('refuses what is not an nbformat 4 notebook, with why', () => {
    expect(() =>
      planImport({ ...NOTEBOOK, nbformat: 3 }, 'replace', 'old.ipynb')
    ).toThrow(
      'old.ipynb cannot be imported: It is not an nbformat 4 notebook (nbformat: 4).'
    );
    expect(() =>
      planImport({ nbformat: 4, cells: 'none' }, 'replace', 'x.yaml')
    ).toThrow('x.yaml cannot be imported: Its cells are not a list.');
    expect(() =>
      planImport(
        { nbformat: 4, cells: [{ cell_type: 'code' }] },
        'replace',
        'x.yaml'
      )
    ).toThrow(
      'x.yaml cannot be imported: Its cell 1 has no source: a text, or a list of lines.'
    );
    expect(() =>
      planImport(
        { nbformat: 4, cells: [{ cell_type: 'image', source: '' }] },
        'replace',
        'x.yaml'
      )
    ).toThrow(
      'x.yaml cannot be imported: Its cell 1 has no cell_type code, markdown or raw.'
    );
    expect(() =>
      planImport(
        {
          nbformat: 4,
          cells: [{ cell_type: 'code', source: '', outputs: 'x' }],
        },
        'replace',
        'x.yaml'
      )
    ).toThrow('Its cell 1 has outputs that are not a list of outputs.');
    expect(() => planImport('just text', 'replace', 'x.yaml')).toThrow(
      'x.yaml cannot be imported: It holds no notebook and no cell.'
    );
    expect(() => planImport({ title: 'deck' }, 'replace', 'x.yaml')).toThrow(
      'x.yaml cannot be imported: It holds no notebook (cells and nbformat) and no cell (cell_type and source).'
    );
  });
});

describe('import, adding its cells', () => {
  it('adds every cell of a notebook, without their ids', () => {
    const plan = planImport(NOTEBOOK, 'append-cells', 'sales.ipynb');
    expect(plan.mode).toBe('append-cells');
    const cells = (plan as { cells: ICell[] }).cells;
    expect(cells.map(cell => cell.source)).toEqual(
      NOTEBOOK.cells.map(cell => cell.source)
    );
    expect(cells.some(cell => 'id' in cell)).toBe(false);
    expect(cells[1].outputs).toEqual(NOTEBOOK.cells[1].outputs);
  });

  it('refuses one cell, and a notebook with no cell', () => {
    expect(() =>
      planImport(NOTEBOOK.cells[0], 'append-cells', 'one.cell.yaml')
    ).toThrow('one.cell.yaml holds one cell, not a notebook');
    expect(() =>
      planImport({ ...NOTEBOOK, cells: [] }, 'append-cells', 'empty.ipynb')
    ).toThrow('empty.ipynb is a notebook with no cell: nothing to add.');
  });
});

describe('import, adding a cell', () => {
  it('adds the cell of a one-cell export, without its id', () => {
    const plan = planImport(
      parse(cellToYaml(NOTEBOOK.cells[1])),
      'append-cell',
      'sales-cell-2.cell.yaml'
    );
    const { id: _id, ...cell } = NOTEBOOK.cells[1];
    expect(plan).toEqual({ mode: 'append-cell', cells: [cell] });
  });

  it('refuses a whole notebook, saying the ways that take one', () => {
    expect(() => planImport(NOTEBOOK, 'append-cell', 'sales.ipynb')).toThrow(
      'sales.ipynb is a whole notebook, not one cell: import it, or add its cells.'
    );
  });

  it('refuses a cell that is not one, with why', () => {
    expect(() =>
      planImport(
        { cell_type: 'markdown', source: 3 },
        'append-cell',
        'x.cell.yaml'
      )
    ).toThrow(
      'x.cell.yaml cannot be imported: Its cell has no source: a text, or a list of lines.'
    );
  });
});
