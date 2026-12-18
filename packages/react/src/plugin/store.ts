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
  /** Whether the editor holds changes its file does not. */
  dirty: boolean;
  /** When it was last saved, by this page. */
  savedAt?: Date;
  saving: boolean;
  saveError?: string;
};

export const notebooksStore = createStore<NotebooksState>(() => ({
  entries: [],
  loading: false,
  saving: false,
  dirty: false,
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

/** The open notebook as its file holds it, serialized: what "unsaved" is said against. */
let baseline: string | undefined;

const serialized = (): string | undefined => {
  const model = openAdapter()?.model;
  return model ? JSON.stringify(model.toJSON()) : undefined;
};

/** The editor, as it now is, is what the file holds: said once it has loaded. */
export function baselineOpenNotebook(): void {
  baseline = serialized();
  notebooksStore.setState({ dirty: false });
}

/** Whether the editor holds what its file does not, looked at again. */
export function checkOpenNotebookDirty(): void {
  const now = serialized();
  if (baseline === undefined || now === undefined) {
    return;
  }
  const dirty = now !== baseline;
  if (getNotebooksState().dirty !== dirty) {
    notebooksStore.setState({ dirty });
  }
}

/**
 * Which request to open is the latest: an answer that arrives after a newer
 * request, or after a close, is dropped.
 */
let opening = 0;

/**
 * Before the editor is replaced or closed: what it holds and its file does
 * not is written first. A save that fails throws, and the notebook stays.
 */
async function saveBeforeLeaving(): Promise<void> {
  checkOpenNotebookDirty();
  if (getNotebooksState().dirty && openAdapter()?.model) {
    await saveOpenNotebook();
  }
}

/**
 * Read a notebook and show it. The notebook already open stays as it is:
 * reading its file again would replace what the editor holds.
 */
export async function openNotebook(path: string): Promise<void> {
  if (getNotebooksState().open === path) {
    notebooksStore.setState({ openError: undefined });
    return;
  }
  const request = ++opening;
  try {
    await saveBeforeLeaving();
    const response = await fetch(api(path), {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Could not open ${path}: ${await failure(response)}`);
    }
    const body = (await response.json()) as { content: INotebookContent };
    if (request !== opening) {
      return;
    }
    baseline = undefined;
    notebooksStore.setState({
      open: path,
      content: body.content,
      openError: undefined,
      savedAt: undefined,
      saveError: undefined,
      dirty: false,
    });
  } catch (error) {
    if (request === opening) {
      notebooksStore.setState({
        openError: String((error as Error).message ?? error),
      });
    }
    throw error;
  }
}

/** Close the open notebook, its unsaved changes written first. */
export async function closeNotebook(): Promise<void> {
  const request = ++opening;
  await saveBeforeLeaving();
  if (request !== opening) {
    return;
  }
  baseline = undefined;
  notebooksStore.setState({
    open: undefined,
    content: undefined,
    openError: undefined,
    savedAt: undefined,
    saveError: undefined,
    dirty: false,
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
    const content = JSON.stringify(model.toJSON());
    const sent = JSON.stringify({ content: JSON.parse(content) });
    const response = await fetch(api(open), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: sent,
    });
    if (!response.ok) {
      throw new Error(`Could not save ${open}: ${await failure(response)}`);
    }
    const entry = (await response.json()) as NotebookEntry;
    if (getNotebooksState().open === open) {
      // What was written is what the file holds; typed since is unsaved.
      baseline = content;
    }
    notebooksStore.setState(state => ({
      saving: false,
      savedAt: new Date(),
      entries: state.entries.map(each =>
        each.path === entry.path ? entry : each
      ),
    }));
    checkOpenNotebookDirty();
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
