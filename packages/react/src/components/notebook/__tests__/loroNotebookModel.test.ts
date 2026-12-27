/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * JupyterLab's own notebook and cell models on a Loro shared notebook:
 * what a collaborator or the server writes into the room shows in the
 * models the notebook widget draws, cell by cell, and what the models write
 * reaches the room.
 */

import { describe, expect, it } from '@jest/globals';
import type { ICodeCellModel } from '@jupyterlab/cells';
import { NotebookModel } from '@jupyterlab/notebook/lib/model';
import { LoroNotebook, type LoroCodeCell } from '@datalayer/loro-sync/jupyter';

/** Two notebooks on one document, each sending the other what it writes. */
const pair = () => {
  const a = new LoroNotebook();
  const b = new LoroNotebook();
  a.doc.subscribeLocalUpdates(bytes => {
    b.doc.import(bytes);
  });
  b.doc.subscribeLocalUpdates(bytes => {
    a.doc.import(bytes);
  });
  return { a, b };
};

const code = (id: string, source: string) => ({
  id,
  cell_type: 'code' as const,
  source,
  metadata: {},
  outputs: [],
  execution_count: null,
});

const sources = (model: NotebookModel): string[] =>
  Array.from({ length: model.cells.length }, (_unused, index) =>
    model.cells.get(index).sharedModel.getSource()
  );

describe('NotebookModel on a LoroNotebook', () => {
  it('draws the cells of the room and follows what a collaborator does', () => {
    const { a, b } = pair();
    a.insertCells(0, [code('one', 'x = 1'), code('two', 'x = 2')]);
    const model = new NotebookModel({
      sharedModel: b,
      collaborationEnabled: true,
    });
    expect(model.collaborative).toBe(true);
    expect(model.sharedModel).toBe(b);
    expect(sources(model)).toEqual(['x = 1', 'x = 2']);
    const second = model.cells.get(1);

    // A cell typed in by the collaborator: the same cell model, its text patched.
    a.cells[1].updateSource(4, 5, '20');
    expect(model.cells.get(1)).toBe(second);
    expect(second.sharedModel.getSource()).toBe('x = 20');

    // Inserted, moved, deleted.
    a.insertCell(1, { cell_type: 'markdown', source: '# Title', id: 'title' });
    expect(sources(model)).toEqual(['x = 1', '# Title', 'x = 20']);
    expect(model.cells.get(1).type).toBe('markdown');
    expect(model.cells.get(2)).toBe(second);
    a.moveCell(1, 0);
    expect(sources(model)).toEqual(['# Title', 'x = 1', 'x = 20']);
    a.deleteCell(1);
    expect(sources(model)).toEqual(['# Title', 'x = 20']);

    model.dispose();
    a.dispose();
    b.dispose();
  });

  it('shows what the server writes while a cell runs: state, a stream growing in place, the count', () => {
    const { a, b } = pair();
    a.insertCells(0, [code('run', 'print("a"); print("b")')]);
    const model = new NotebookModel({
      sharedModel: b,
      collaborationEnabled: true,
    });
    const cell = model.cells.get(0) as ICodeCellModel;
    const server = a.cells[0] as LoroCodeCell;

    server.executionState = 'running';
    expect(cell.executionState).toBe('running');
    server.setOutputs([{ output_type: 'stream', name: 'stdout', text: 'a\n' }]);
    expect(cell.outputs.length).toBe(1);
    const output = cell.outputs.get(0);
    server.appendStreamOutput(0, 'b\n');
    // The same output, longer: nothing is rebuilt.
    expect(cell.outputs.length).toBe(1);
    expect(cell.outputs.get(0)).toBe(output);
    expect(cell.outputs.get(0).toJSON()).toMatchObject({
      output_type: 'stream',
      name: 'stdout',
      text: 'a\nb\n',
    });
    a.transact(() => {
      server.execution_count = 7;
      server.executionState = 'idle';
    });
    expect(cell.executionCount).toBe(7);
    expect(cell.executionState).toBe('idle');

    model.dispose();
    a.dispose();
    b.dispose();
  });

  it('writes what the models change into the room, and undoes only its own changes', () => {
    const { a, b } = pair();
    a.insertCells(0, [code('one', 'x = 1')]);
    const model = new NotebookModel({
      sharedModel: b,
      collaborationEnabled: true,
    });
    const cell = model.cells.get(0);

    cell.sharedModel.setSource('x = 100');
    cell.setMetadata('tags', ['mine']);
    expect(a.cells[0].getSource()).toBe('x = 100');
    expect(a.cells[0].getMetadata('tags')).toEqual(['mine']);
    model.sharedModel.insertCell(1, { cell_type: 'code', source: 'y = 2' });
    expect(a.cells.map(shared => shared.getSource())).toEqual([
      'x = 100',
      'y = 2',
    ]);
    expect(model.cells.length).toBe(2);

    // The collaborator writes, then the local user undoes: the collaborator's text stays.
    a.cells[0].updateSource(0, 0, '# theirs\n');
    expect(model.sharedModel.canUndo()).toBe(true);
    model.sharedModel.undo();
    expect(model.cells.length).toBe(1);
    expect(a.cells.map(shared => shared.getSource())).toEqual([
      '# theirs\nx = 100',
    ]);
    model.sharedModel.redo();
    expect(a.cells.map(shared => shared.getSource())).toEqual([
      '# theirs\nx = 100',
      'y = 2',
    ]);

    // nbformat out of the model is what the room holds.
    expect((model.toJSON() as any).cells.map((c: any) => c.source)).toEqual([
      '# theirs\nx = 100',
      'y = 2',
    ]);

    model.dispose();
    a.dispose();
    b.dispose();
  });

  it('opens 1,000 cells from a snapshot and patches one cell per remote edit', () => {
    const source = new LoroNotebook();
    source.insertCells(
      0,
      Array.from({ length: 1000 }, (_unused, index) =>
        code(`c${index}`, `x_${index} = ${index}`)
      )
    );
    const snapshot = source.doc.export({ mode: 'snapshot' });

    const shared = new LoroNotebook();
    const start = performance.now();
    shared.suspend();
    shared.doc.import(snapshot);
    shared.resume();
    const model = new NotebookModel({
      sharedModel: shared,
      collaborationEnabled: true,
    });
    const opened = performance.now() - start;
    expect(model.cells.length).toBe(1000);

    source.doc.subscribeLocalUpdates(bytes => {
      shared.doc.import(bytes);
    });
    const untouched = model.cells.get(10);
    const target = model.cells.get(500);
    let contentChanges = 0;
    let cellListChanges = 0;
    target.contentChanged.connect(() => contentChanges++);
    model.cells.changed.connect(() => cellListChanges++);
    const edits = 200;
    const typed = performance.now();
    for (let index = 0; index < edits; index++) {
      source.cells[500].updateSource(0, 0, '#');
    }
    const perEdit = (performance.now() - typed) / edits;
    expect(target.sharedModel.getSource().startsWith('#'.repeat(edits))).toBe(
      true
    );
    expect(contentChanges).toBe(edits);
    // The list of cells is not touched by an edit in one of them.
    expect(cellListChanges).toBe(0);
    expect(model.cells.get(10)).toBe(untouched);
    expect(model.cells.get(500)).toBe(target);
    // eslint-disable-next-line no-console
    console.log(
      `[bench] NotebookModel on LoroNotebook: 1000 cells open in ${opened.toFixed(1)} ms (snapshot import + cell models); a remote keystroke reaches its cell model in ${perEdit.toFixed(3)} ms`
    );
    expect(opened).toBeLessThan(5000);

    model.dispose();
    source.dispose();
    shared.dispose();
  });
});
