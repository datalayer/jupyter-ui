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
  getNotebooksState,
  notebooksStore,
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
