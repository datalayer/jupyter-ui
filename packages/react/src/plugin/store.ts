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
 * server`'s `/notebooks`); the cells run on the Jupyter server the host names.
 * The open notebook is a jupyter-react `Notebook` whose id is
 * {@link notebookIdOf} its path, so the notebook tools reach it in the
 * notebook store by that id.
 *
 * A notebook of the reader's spaces, opened here ({@link openSpaceNotebook}),
 * is open under `space/<id>` and saved back to its space; it is not a file of
 * the served directory.
 *
 * @module plugin/store
 */

import type { INotebookContent } from '@jupyterlab/nbformat';
import type { OpenArtifactRequest } from '@datalayer/reactor';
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
  /** The examples the command ships: each opens as a copy in the directory ({@link openExample}); `path` is the example's file name. */
  examples: NotebookEntry[];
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
  /** When the open notebook came from one of the reader's spaces: which, and whether Save writes to it. */
  space?: SpaceOrigin;
};

/** Where a notebook opened from a space came from. */
export type SpaceOrigin = {
  /** The notebook's name in the space. */
  title: string;
  /** The space's name. */
  name: string;
  /** The notebook's id in the space. */
  artifact: string;
  /** Whether Save writes it back to the space; else the notebook here is a copy. */
  saves: boolean;
};

/** How the open notebook of a space is written back; none for a copy, or a file. */
let spaceWrite: ((content: unknown) => Promise<void>) | undefined;

export const notebooksStore = createStore<NotebooksState>(() => ({
  entries: [],
  examples: [],
  loading: false,
  saving: false,
  dirty: false,
}));

export const useNotebooksState = (): NotebooksState => useStore(notebooksStore);

export const getNotebooksState = (): NotebooksState =>
  notebooksStore.getState();

/** The id of the jupyter-react `Notebook` that shows a path. */
export const notebookIdOf = (path: string): string =>
  `jupyter-react-server:${path}`;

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

/** The served directory's notebooks, and the examples, fetched again. */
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
      examples: NotebookEntry[];
    };
    notebooksStore.setState({
      entries: body.notebooks,
      examples: body.examples,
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
  const { space } = getNotebooksState();
  if (space && !space.saves) {
    // A copy has nowhere to go: what was typed in it goes with it.
    return;
  }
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
    spaceWrite = undefined;
    notebooksStore.setState({
      open: path,
      content: body.content,
      openError: undefined,
      savedAt: undefined,
      saveError: undefined,
      dirty: false,
      space: undefined,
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
  spaceWrite = undefined;
  notebooksStore.setState({
    open: undefined,
    content: undefined,
    openError: undefined,
    savedAt: undefined,
    saveError: undefined,
    dirty: false,
    space: undefined,
  });
}

/** The folder a notebook of a space is open under: `space/<artifact id>`. */
export const SPACE_FOLDER = 'space';

/**
 * Open a notebook of the reader's spaces, as the reactor's `ArtifactOpeners`
 * hands it: its unsaved changes to the open notebook written first, then its
 * nbformat read and shown, on the host's kernels like any other. Save writes
 * it back through the request's `write`; a request without one opens a copy,
 * and the page says so.
 *
 * Rejects with a sentence when the content is not a notebook.
 */
export async function openSpaceNotebook(
  request: OpenArtifactRequest
): Promise<void> {
  if (getNotebooksState().open === `${SPACE_FOLDER}/${request.id}`) {
    // Already open: reading it again would replace what the editor holds,
    // and its changes would no longer be seen as unsaved.
    notebooksStore.setState({ openError: undefined });
    return;
  }
  const asked = ++opening;
  await saveBeforeLeaving();
  const content = (await request.content.read()) as INotebookContent;
  if (
    !content ||
    typeof content !== 'object' ||
    !Array.isArray(content.cells)
  ) {
    throw new Error('This notebook has no cells to show: it is not nbformat.');
  }
  if (asked !== opening) {
    return;
  }
  baseline = undefined;
  spaceWrite = request.content.write;
  notebooksStore.setState({
    open: `${SPACE_FOLDER}/${request.id}`,
    content,
    openError: undefined,
    savedAt: undefined,
    saveError: undefined,
    dirty: false,
    space: {
      title: request.name?.trim() || 'Untitled notebook',
      name: request.location?.name ?? request.location?.handle ?? 'Your space',
      artifact: request.id,
      saves: spaceWrite !== undefined,
    },
  });
}

/**
 * Create a notebook at a path, and open it: empty, or starting as a copy of
 * an example (its file name, as the list of examples gives it).
 */
export async function createNotebook(
  path: string,
  example?: string
): Promise<NotebookEntry> {
  const response = await fetch(api(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(example ? { path, example } : { path }),
  });
  if (!response.ok) {
    throw new Error(`Could not create ${path}: ${await failure(response)}`);
  }
  const entry = (await response.json()) as NotebookEntry;
  await loadNotebooks();
  await openNotebook(entry.path);
  return entry;
}

/**
 * Open an example: a copy of it is written in the served directory, under
 * the first free name, so its code runs beside the directory's files; the
 * list is read again and the copy opened. The example itself is unchanged.
 */
export async function openExample(name: string): Promise<NotebookEntry> {
  // Asked now: a notebook opened, or closed, while the copy is being written
  // is the newer choice, and the copy is then listed without being opened.
  const asked = ++opening;
  const response = await fetch(api(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ example: name }),
  });
  if (!response.ok) {
    throw new Error(
      `Could not open the example ${name}: ${await failure(response)}`
    );
  }
  const entry = (await response.json()) as NotebookEntry;
  await loadNotebooks();
  if (asked === opening) {
    await openNotebook(entry.path);
  }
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
  const { space } = getNotebooksState();
  if (space) {
    return saveToSpace(open, space, JSON.stringify(model.toJSON()));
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

/** Write the open notebook of a space back to it; what it answers for the list is an entry of its own. */
async function saveToSpace(
  open: string,
  space: SpaceOrigin,
  content: string
): Promise<NotebookEntry> {
  const entry: NotebookEntry = {
    path: open,
    name: space.title,
    folder: SPACE_FOLDER,
    size: content.length,
    modified: new Date().toISOString(),
    title: space.title,
    cells: null,
  };
  if (!spaceWrite) {
    const error = `This notebook is a copy from ${space.name}: there is nowhere to save it.`;
    notebooksStore.setState({ saveError: error });
    throw new Error(error);
  }
  notebooksStore.setState({ saving: true, saveError: undefined });
  try {
    await spaceWrite(JSON.parse(content));
    if (getNotebooksState().open === open) {
      baseline = content;
    }
    notebooksStore.setState({ saving: false, savedAt: new Date() });
    checkOpenNotebookDirty();
    return entry;
  } catch (error) {
    notebooksStore.setState({
      saving: false,
      saveError: `Not saved to ${space.name}: ${String((error as Error).message ?? error)}`,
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
