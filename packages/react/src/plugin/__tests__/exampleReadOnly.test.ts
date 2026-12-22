/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * An example opens as it ships, read-only: read from `/examples/<name>`,
 * never saved, never imported into, its cells read by the agent but never
 * written or run; Make a copy opens the reader's own copy, which is. And an
 * import applies to the open notebook's editor: the whole notebook replaced,
 * or cells added after the last one.
 */

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { notebookStore } from '../../components/notebook/NotebookState';
import { registerNotebookCommands } from '../commands';
import { planImport } from '../notebookSpec';
import {
  applyImportToOpenNotebook,
  closeNotebook,
  configureNotebooks,
  EXAMPLE_FOLDER,
  getNotebooksState,
  notebookIdOf,
  notebooksStore,
  openActiveCell,
  openExample,
  openNotebookContent,
  readOnlyReason,
  saveOpenNotebook,
  viewExample,
} from '../store';

const notebook = (title: string) => ({
  cells: [
    { cell_type: 'markdown', metadata: {}, source: `# ${title}` },
    {
      cell_type: 'code',
      metadata: {},
      source: 'a = 1',
      outputs: [],
      execution_count: null,
    },
  ],
  metadata: {},
  nbformat: 4,
  nbformat_minor: 5,
});

const entry = (path: string) => ({
  path,
  name: path,
  folder: '',
  size: 10,
  modified: '2026-12-22T00:00:00Z',
  title: 'Getting started',
  cells: 2,
});

/** The API of `jupyter-react server`, the examples read at `/examples/<name>`. */
const serveApi = () =>
  jest.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/examples/')) {
      const name = decodeURIComponent(url.split('/examples/')[1]);
      return name === 'getting-started.ipynb'
        ? ({
            ok: true,
            json: async () => ({
              ...entry(name),
              content: notebook('Getting started'),
            }),
          } as unknown as Response)
        : ({
            ok: false,
            statusText: 'Not Found',
            json: async () => ({ detail: `No example ${name}` }),
          } as unknown as Response);
    }
    if (init?.method === 'POST') {
      return {
        ok: true,
        status: 201,
        json: async () => entry('getting-started.ipynb'),
      } as unknown as Response;
    }
    if (url.endsWith('/notebooks')) {
      return {
        ok: true,
        json: async () => ({
          directory: '/work',
          notebooks: [entry('getting-started.ipynb')],
          examples: [entry('getting-started.ipynb')],
        }),
      } as unknown as Response;
    }
    return {
      ok: true,
      json: async () => ({ content: notebook('My copy') }),
    } as unknown as Response;
  });

/** Just enough shared notebook model to see what an import does to it. */
const fakeEditor = (path: string, activeCellIndex = 1) => {
  const done: Array<[string, unknown[]]> = [];
  let cells: unknown[] = [...notebook('Mine').cells];
  const shared = {
    get cells() {
      return cells;
    },
    transact: (change: () => void) => change(),
    deleteCellRange: (from: number, to: number) => {
      done.push(['deleteCellRange', [from, to]]);
      cells = [...cells.slice(0, from), ...cells.slice(to)];
    },
    setMetadata: (metadata: unknown) => done.push(['setMetadata', [metadata]]),
    insertCells: (index: number, added: unknown[]) => {
      done.push(['insertCells', [index, added]]);
      cells = [...cells.slice(0, index), ...added, ...cells.slice(index)];
    },
  };
  const model = {
    sharedModel: shared,
    toJSON: () => ({ ...notebook('Mine'), cells }),
    cells: {
      get length() {
        return cells.length;
      },
      get: (index: number) => ({ toJSON: () => cells[index] }),
    },
  };
  const notebooks = new Map(notebookStore.getState().notebooks);
  notebooks.set(notebookIdOf(path), {
    adapter: {
      model,
      notebook: { activeCellIndex },
      readAllCells: () => [{ index: 0, type: 'markdown', source: '# Mine' }],
      updateCell: () => '+',
    },
  } as never);
  notebookStore.getState().setNotebooks(notebooks);
  return { done, cells: () => cells };
};

type Registered = { id: string; execute: (argument?: unknown) => unknown };

const register = (): Map<string, Registered> => {
  const commands = new Map<string, Registered>();
  registerNotebookCommands(((command: Registered) => {
    commands.set(command.id, command);
    return () => commands.delete(command.id);
  }) as never);
  return commands;
};

const original = globalThis.fetch;

beforeEach(async () => {
  configureNotebooks({ backendUrl: 'http://127.0.0.1:8796' });
  await closeNotebook();
  notebookStore.getState().setNotebooks(new Map());
  notebooksStore.setState({ entries: [], examples: [], saveError: undefined });
});

afterEach(() => {
  globalThis.fetch = original;
});

describe('an example', () => {
  it('opens as it ships, read-only, and writes nothing to open', async () => {
    const fetcher = serveApi();
    globalThis.fetch = fetcher as unknown as typeof fetch;
    await viewExample('getting-started.ipynb');
    const state = getNotebooksState();
    expect(state.open).toBe(`${EXAMPLE_FOLDER}/getting-started.ipynb`);
    expect(state.example).toBe('getting-started.ipynb');
    expect(state.content).toEqual(notebook('Getting started'));
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
      'http://127.0.0.1:8796/examples/getting-started.ipynb',
    ]);
    expect(
      fetcher.mock.calls.some(
        ([, init]) => (init as RequestInit | undefined)?.method !== undefined
      )
    ).toBe(false);
    expect(readOnlyReason()).toBe(
      'getting-started.ipynb is an example, read-only: make a copy of it to edit it.'
    );
  });

  it('says why an example that is not there does not open', async () => {
    globalThis.fetch = serveApi() as unknown as typeof fetch;
    await expect(viewExample('missing.ipynb')).rejects.toThrow(
      'Could not open the example missing.ipynb: No example missing.ipynb'
    );
    expect(getNotebooksState().open).toBeUndefined();
    expect(getNotebooksState().openError).toContain('missing.ipynb');
  });

  it('is never saved, and says so', async () => {
    const fetcher = serveApi();
    globalThis.fetch = fetcher as unknown as typeof fetch;
    await viewExample('getting-started.ipynb');
    fakeEditor(getNotebooksState().open!);
    await expect(saveOpenNotebook()).rejects.toThrow(
      'getting-started.ipynb is an example, read-only: make a copy of it to edit it.'
    );
    expect(getNotebooksState().saveError).toContain('read-only');
    expect(
      fetcher.mock.calls.some(
        ([, init]) => (init as RequestInit | undefined)?.method === 'PUT'
      )
    ).toBe(false);
  });

  it('takes no import, and is left as it was', async () => {
    globalThis.fetch = serveApi() as unknown as typeof fetch;
    await viewExample('getting-started.ipynb');
    const editor = fakeEditor(getNotebooksState().open!);
    const plan = planImport(notebook('Other'), 'replace', 'other.ipynb');
    expect(() => applyImportToOpenNotebook(plan)).toThrow(
      'is an example, read-only'
    );
    expect(editor.done).toEqual([]);
  });

  it('exports all the same: the notebook and the active cell', async () => {
    globalThis.fetch = serveApi() as unknown as typeof fetch;
    await viewExample('getting-started.ipynb');
    fakeEditor(getNotebooksState().open!, 1);
    expect(openNotebookContent().cells).toHaveLength(2);
    expect(openActiveCell()).toEqual({
      cell: notebook('Mine').cells[1],
      index: 1,
    });
  });

  it('lets the agent read its cells, never write or run them', async () => {
    globalThis.fetch = serveApi() as unknown as typeof fetch;
    await viewExample('getting-started.ipynb');
    fakeEditor(getNotebooksState().open!);
    const commands = register();
    const read = await commands.get('notebooks.readAllCells')!.execute({});
    expect(JSON.stringify(read)).toContain('# Mine');
    for (const id of [
      'notebooks.updateCell',
      'notebooks.insertCell',
      'notebooks.deleteCells',
      'notebooks.runCell',
      'notebooks.executeCodeInNotebook',
    ]) {
      await expect(
        commands.get(id)!.execute({ index: 0, source: 'x' })
      ).rejects.toThrow(
        'getting-started.ipynb is an example, read-only: make a copy of it to edit it. Make one with notebooks_open_example, then work on the copy.'
      );
    }
    await expect(commands.get('notebooks.save')!.execute()).rejects.toThrow(
      'read-only'
    );
  });

  it('Make a copy opens the reader’s own copy, which is no longer read-only', async () => {
    const fetcher = serveApi();
    globalThis.fetch = fetcher as unknown as typeof fetch;
    await viewExample('getting-started.ipynb');
    await openExample('getting-started.ipynb');
    const state = getNotebooksState();
    expect(state.open).toBe('getting-started.ipynb');
    expect(state.example).toBeUndefined();
    expect(readOnlyReason()).toBeUndefined();
    const posted = fetcher.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === 'POST'
    );
    expect(JSON.parse(String((posted![1] as RequestInit).body))).toEqual({
      example: 'getting-started.ipynb',
    });
  });
});

describe('an import into a notebook of the directory', () => {
  const opened = async () => {
    globalThis.fetch = serveApi() as unknown as typeof fetch;
    notebooksStore.setState({ open: 'mine.ipynb', example: undefined });
    return fakeEditor('mine.ipynb');
  };

  it('replaces the whole notebook, its metadata too', async () => {
    const editor = await opened();
    const incoming = {
      ...notebook('Other'),
      metadata: { kernelspec: { name: 'python3' } },
    };
    applyImportToOpenNotebook(planImport(incoming, 'replace', 'other.yaml'));
    expect(editor.done.map(([name]) => name)).toEqual([
      'deleteCellRange',
      'setMetadata',
      'insertCells',
    ]);
    expect(editor.done[0][1]).toEqual([0, 2]);
    expect(editor.done[1][1]).toEqual([{ kernelspec: { name: 'python3' } }]);
    expect(editor.cells()).toEqual(incoming.cells);
  });

  it('adds every cell of a notebook after the last one', async () => {
    const editor = await opened();
    applyImportToOpenNotebook(
      planImport(notebook('Other'), 'append-cells', 'other.ipynb')
    );
    expect(editor.done.map(([name]) => name)).toEqual(['insertCells']);
    expect(editor.done[0][1][0]).toBe(2);
    expect(editor.cells()).toHaveLength(4);
  });

  it('adds one cell after the last one', async () => {
    const editor = await opened();
    applyImportToOpenNotebook(
      planImport(
        { cell_type: 'markdown', source: 'Added' },
        'append-cell',
        'x.cell.yaml'
      )
    );
    expect(editor.cells()).toHaveLength(3);
    expect(editor.cells()[2]).toEqual({
      cell_type: 'markdown',
      source: 'Added',
      metadata: {},
    });
  });

  it('says when no notebook is open', () => {
    notebooksStore.setState({ open: undefined });
    expect(() =>
      applyImportToOpenNotebook(
        planImport(notebook('Other'), 'replace', 'other.ipynb')
      )
    ).toThrow('No notebook is open to import into.');
    expect(() => openActiveCell()).toThrow(
      'No notebook is open to export a cell of.'
    );
  });
});
