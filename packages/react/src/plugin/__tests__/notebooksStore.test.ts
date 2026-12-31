/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Opening and closing notebooks: the open one is not read again, and an
 * answer that arrives after a newer request or a close is dropped.
 */

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import {
  closeNotebook,
  configureNotebooks,
  createNotebook,
  getNotebooksState,
  loadNotebooks,
  notebooksStore,
  openExample,
  openNotebook,
} from '../store';

const notebook = (title: string) => ({
  cells: [{ cell_type: 'markdown', metadata: {}, source: `# ${title}` }],
  metadata: {},
  nbformat: 4,
  nbformat_minor: 5,
});

/** A fetch whose answers are released by the test, by path. */
const heldFetch = () => {
  const release = new Map<string, () => void>();
  const calls: string[] = [];
  const fetcher = jest.fn((input: unknown) => {
    const url = String(input);
    const path = decodeURIComponent(url.split('/notebooks/')[1] ?? '');
    calls.push(path);
    return new Promise<Response>(resolve => {
      release.set(path, () =>
        resolve({
          ok: true,
          json: async () => ({ content: notebook(path) }),
        } as unknown as Response)
      );
    });
  });
  return { fetcher, release, calls };
};

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

describe('the notebooks store', () => {
  const original = globalThis.fetch;

  beforeEach(() => {
    configureNotebooks({ backendUrl: 'http://127.0.0.1:8796' });
    notebooksStore.setState({
      open: undefined,
      content: undefined,
      openError: undefined,
      dirty: false,
    });
  });

  afterEach(() => {
    globalThis.fetch = original;
  });

  it('does not read again the notebook already open', async () => {
    const { fetcher, release, calls } = heldFetch();
    globalThis.fetch = fetcher as unknown as typeof fetch;
    const first = openNotebook('a.ipynb');
    await settle();
    release.get('a.ipynb')!();
    await first;
    const held = getNotebooksState().content;
    await openNotebook('a.ipynb');
    expect(calls).toEqual(['a.ipynb']);
    expect(getNotebooksState().content).toBe(held);
  });

  it('drops the answer of a request a newer one replaced', async () => {
    const { fetcher, release } = heldFetch();
    globalThis.fetch = fetcher as unknown as typeof fetch;
    const slow = openNotebook('a.ipynb');
    await settle();
    const fast = openNotebook('b.ipynb');
    await settle();
    release.get('b.ipynb')!();
    await fast;
    release.get('a.ipynb')!();
    await slow;
    expect(getNotebooksState().open).toBe('b.ipynb');
  });

  it('drops the answer that arrives after a close', async () => {
    const { fetcher, release } = heldFetch();
    globalThis.fetch = fetcher as unknown as typeof fetch;
    const pending = openNotebook('a.ipynb');
    await settle();
    await closeNotebook();
    release.get('a.ipynb')!();
    await pending;
    expect(getNotebooksState().open).toBeUndefined();
  });
});

describe('an example', () => {
  const original = globalThis.fetch;

  beforeEach(async () => {
    configureNotebooks({ backendUrl: 'http://127.0.0.1:8796' });
    await closeNotebook();
    notebooksStore.setState({
      entries: [],
      examples: [],
      openError: undefined,
    });
  });

  afterEach(() => {
    globalThis.fetch = original;
  });

  const entry = (path: string, title: string) => ({
    path,
    name: path,
    folder: '',
    size: 10,
    modified: '2026-12-18T00:00:00Z',
    title,
    cells: 3,
  });

  /** The API of `jupyter-react server`: a copy of an example is created, then listed and read. */
  const serveApi = (created: string[]) =>
    jest.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST') {
        const { example } = JSON.parse(String(init.body)) as {
          example: string;
        };
        if (example !== 'getting-started.ipynb') {
          return {
            ok: false,
            statusText: 'Not Found',
            json: async () => ({ detail: `No example ${example}` }),
          } as unknown as Response;
        }
        created.push('getting-started-1.ipynb');
        return {
          ok: true,
          status: 201,
          json: async () => entry('getting-started-1.ipynb', 'Getting started'),
        } as unknown as Response;
      }
      if (url.endsWith('/notebooks')) {
        return {
          ok: true,
          json: async () => ({
            directory: '/work',
            notebooks: created.map(path => entry(path, 'Getting started')),
            examples: [entry('getting-started.ipynb', 'Getting started')],
          }),
        } as unknown as Response;
      }
      return {
        ok: true,
        json: async () => ({ content: notebook('Getting started') }),
      } as unknown as Response;
    });

  it('lists the examples beside the directory', async () => {
    globalThis.fetch = serveApi([]) as unknown as typeof fetch;
    await loadNotebooks();
    expect(getNotebooksState().entries).toEqual([]);
    expect(getNotebooksState().examples.map(each => each.path)).toEqual([
      'getting-started.ipynb',
    ]);
  });

  it('opens a copy written in the directory, listed with its notebooks', async () => {
    const fetcher = serveApi([]);
    globalThis.fetch = fetcher as unknown as typeof fetch;
    const copy = await openExample('getting-started.ipynb');
    expect(copy.path).toBe('getting-started-1.ipynb');
    const posted = fetcher.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === 'POST'
    );
    expect(JSON.parse(String((posted![1] as RequestInit).body))).toEqual({
      example: 'getting-started.ipynb',
    });
    expect(getNotebooksState().open).toBe('getting-started-1.ipynb');
    expect(getNotebooksState().entries.map(each => each.path)).toEqual([
      'getting-started-1.ipynb',
    ]);
  });

  it('starts a new notebook as an example, under the path asked for', async () => {
    const fetcher = serveApi([]);
    globalThis.fetch = fetcher as unknown as typeof fetch;
    await createNotebook('mine.ipynb', 'getting-started.ipynb');
    const posted = fetcher.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === 'POST'
    );
    // Both: where the notebook goes, and what it starts as.
    expect(JSON.parse(String((posted![1] as RequestInit).body))).toEqual({
      path: 'mine.ipynb',
      example: 'getting-started.ipynb',
    });
    await expect(createNotebook('other.ipynb', 'nope.ipynb')).rejects.toThrow(
      'No example nope.ipynb'
    );
  });

  it('says why an example that is not there does not open', async () => {
    globalThis.fetch = serveApi([]) as unknown as typeof fetch;
    await expect(openExample('missing.ipynb')).rejects.toThrow(
      'Could not open the example missing.ipynb: No example missing.ipynb'
    );
    expect(getNotebooksState().open).toBeUndefined();
  });
});
