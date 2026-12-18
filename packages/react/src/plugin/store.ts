/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What the notebooks plugin knows: the served directory's notebooks, the one
 * open, and where the kernels are.
 *
 * The list and the content come from the notebooks API (`jupyter-react
 * serve`'s `/notebooks`); the cells run on the Jupyter server the host names.
 * The open notebook is a jupyter-react `Notebook` whose id is
 * {@link notebookIdOf} its path, so the notebook tools reach it in the
 * notebook store by that id.
 *
 * @module plugin/store
 */

import type { INotebookContent } from '@jupyterlab/nbformat';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { notebookStore } from '../components/notebook/NotebookState';

/** One notebook of the served directory, as the API lists it. */
export type NotebookEntry = {
  /** Its path from the served directory, `/` between folders: its id. */
  path: string;
  name: string;
  /** The folder it is in, empty at the top. */
  folder: string;
  size: number;
  /** ISO 8601. */
  modified: string;
  /** Its first Markdown heading, when it opens with one. */
  title: string | null;
  /** How many cells, when it was small enough to count. */
  cells: number | null;
};

/** Where the kernels are: a Jupyter server and its token. */
export type JupyterServerConnection = { url: string; token: string };

export type NotebooksState = {
  backendUrl?: string;
  jupyter?: JupyterServerConnection;
  /** The served directory, as the server says it. */
  directory?: string;
  entries: NotebookEntry[];
  loading: boolean;
  error?: string;
  /** The open notebook's path. */
  open?: string;
  /** Its content as it was read; the editor holds it from there. */
  content?: INotebookContent;
  /** Why the last notebook asked for did not open. */
  openError?: string;
  /** When it was last saved, by this page. */
  savedAt?: Date;
  saving: boolean;
  saveError?: string;
};

export const notebooksStore = createStore<NotebooksState>(() => ({
  entries: [],
  loading: false,
  saving: false,
}));

export const useNotebooksState = (): NotebooksState => useStore(notebooksStore);

export const getNotebooksState = (): NotebooksState =>
  notebooksStore.getState();

/** The id of the jupyter-react `Notebook` that shows a path. */
export const notebookIdOf = (path: string): string =>
  `jupyter-react-serve:${path}`;

/** The address of a notebook in the interface, and of its JSON in the API. */
export const notebookAddress = (path: string): string =>
  `/notebooks/${path.split('/').map(encodeURIComponent).join('/')}`;

const api = (path = ''): string => {
  const { backendUrl } = getNotebooksState();
  if (backendUrl === undefined) {
    throw new Error(
      'The notebooks plugin has no backend: configure `backendUrl`.'
    );
  }
  return `${backendUrl.replace(/\/+$/, '')}/notebooks${path ? notebookAddress(path).slice('/notebooks'.length) : ''}`;
};

const failure = async (response: Response): Promise<string> => {
  try {
    const body = (await response.json()) as { detail?: unknown };
    return typeof body.detail === 'string' ? body.detail : response.statusText;
  } catch {
    return response.statusText;
  }
};

export function configureNotebooks(options: {
  backendUrl?: string;
  jupyter?: JupyterServerConnection;
}): void {
  notebooksStore.setState({
    backendUrl: options.backendUrl,
    jupyter: options.jupyter,
  });
}

/** The served directory's notebooks, fetched again. */
export async function loadNotebooks(): Promise<NotebookEntry[]> {
  notebooksStore.setState({ loading: true, error: undefined });
  try {
    const response = await fetch(api(), {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(await failure(response));
    }
    const body = (await response.json()) as {
      directory: string;
      notebooks: NotebookEntry[];
    };
    notebooksStore.setState({
      entries: body.notebooks,
      directory: body.directory,
      loading: false,
    });
    return body.notebooks;
  } catch (error) {
    notebooksStore.setState({
      loading: false,
      error: String((error as Error).message ?? error),
    });
    throw error;
  }
}

/** Read a notebook and show it. */
export async function openNotebook(path: string): Promise<void> {
  try {
    const response = await fetch(api(path), {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Could not open ${path}: ${await failure(response)}`);
    }
    const body = (await response.json()) as { content: INotebookContent };
    notebooksStore.setState({
      open: path,
      content: body.content,
      openError: undefined,
      savedAt: undefined,
      saveError: undefined,
    });
  } catch (error) {
    notebooksStore.setState({
      openError: String((error as Error).message ?? error),
    });
    throw error;
  }
}

export function closeNotebook(): void {
  notebooksStore.setState({
    open: undefined,
    content: undefined,
    savedAt: undefined,
    saveError: undefined,
  });
}

/** Create an empty notebook at a path, and open it. */
export async function createNotebook(path: string): Promise<NotebookEntry> {
  const response = await fetch(api(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ path }),
  });
  if (!response.ok) {
    throw new Error(`Could not create ${path}: ${await failure(response)}`);
  }
  const entry = (await response.json()) as NotebookEntry;
  await loadNotebooks();
  await openNotebook(entry.path);
  return entry;
}

/** The open notebook's editor, once it has registered in the notebook store. */
export function openAdapter() {
  const { open } = getNotebooksState();
  return open
    ? notebookStore.getState().notebooks.get(notebookIdOf(open))?.adapter
    : undefined;
}

/** Write the open notebook, as the editor now holds it, to its file. */
export async function saveOpenNotebook(): Promise<NotebookEntry> {
  const { open } = getNotebooksState();
  const model = openAdapter()?.model;
  if (!open || !model) {
    throw new Error('No notebook is open to save.');
  }
  notebooksStore.setState({ saving: true, saveError: undefined });
  try {
    const response = await fetch(api(open), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ content: model.toJSON() }),
    });
    if (!response.ok) {
      throw new Error(`Could not save ${open}: ${await failure(response)}`);
    }
    const entry = (await response.json()) as NotebookEntry;
    notebooksStore.setState(state => ({
      saving: false,
      savedAt: new Date(),
      entries: state.entries.map(each =>
        each.path === entry.path ? entry : each
      ),
    }));
    return entry;
  } catch (error) {
    notebooksStore.setState({
      saving: false,
      saveError: String((error as Error).message ?? error),
    });
    throw error;
  }
}

/**
 * Resolves once the open notebook's editor is in the notebook store with its
 * model, so a tool called right after opening finds the cells.
 */
export function whenOpenNotebookReady(timeoutMs = 30000): Promise<void> {
  // Polled: the adapter lands in the store before its model is loaded, and
  // the model's arrival is not a change of the store.
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const check = () => {
      if (openAdapter()?.model) {
        resolve();
      } else if (Date.now() > deadline) {
        reject(new Error('The notebook did not finish loading in time.'));
      } else {
        setTimeout(check, 200);
      }
    };
    check();
  });
}
