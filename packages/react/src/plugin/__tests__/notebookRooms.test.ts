/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The room of the open notebook: the Jupyter server's for a notebook of the
 * directory when the server serves rooms (asked once per server), the
 * Datalayer cloud's for a notebook of a space when somebody is signed in,
 * none otherwise, with why. A notebook in a room is not written from here.
 * Two connections of one person to one room are two collaborators of it,
 * and the second one leaves without the first.
 */

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import type { OpenArtifactRequest } from '@datalayer/reactor';

jest.mock('@datalayer/primer-addons', () => ({
  __esModule: true,
  collaboratorColor: () => '#8250df',
}));

import {
  collaboratorsOf,
  type ICollaboratorsAwareness,
} from '../../components/notebook/collaborators/collaborators';
import { notebookStore } from '../../components/notebook/NotebookState';
import {
  cells,
  opened,
  resetRooms,
  RoomSocket,
  seedRoom,
} from '../../jupyter/collaboration/__tests__/roomSocket';
import { CollaborationStatus } from '../../jupyter/collaboration/ICollaborationProvider';
import type { LoroCollaborationProvider } from '../../jupyter/collaboration/providers/LoroCollaborationProvider';
import { createNotebookRoomProvider } from '../roomProvider';
import {
  NO_ROOM,
  forgetJupyterRooms,
  jupyterRooms,
  type NotebooksCollaboration,
} from '../rooms';
import { SPLIT_VIEW_ID_SUFFIX, splitViewNotebookId } from '../splitViewState';
import {
  SPACE_FOLDER,
  closeNotebook,
  configureNotebooks,
  getNotebooksState,
  notebookIdOf,
  notebooksStore,
  openNotebook,
  openSpaceNotebook,
  saveOpenNotebook,
  viewExample,
} from '../store';

const BACKEND = 'http://127.0.0.1:8796';
const JUPYTER = { url: 'http://127.0.0.1:8888', token: 'jupyter-token' };
const CLOUD = 'https://cloud.test';

const nbformat = {
  cells: [{ cell_type: 'markdown', metadata: {}, source: '# Churn' }],
  metadata: {},
  nbformat: 4,
  nbformat_minor: 5,
};

const ada = { id: 'u-ada', name: 'Ada Lovelace', color: '#8250df' };

const signedIn: NotebooksCollaboration = {
  user: () => ada,
  datalayer: () => ({ runUrl: CLOUD, token: 'ada-token' }),
  subscribe: () => () => undefined,
};

const signedOut: NotebooksCollaboration = {
  user: () => undefined,
  datalayer: () => undefined,
  subscribe: () => () => undefined,
};

type Call = { url: string; method: string; authorization?: string };

/** The request JupyterLab's client makes of a URL: jsdom has no `Request` nor `Headers` of its own. */
class FakeHeaders {
  private readonly values = new Map<string, string>();
  constructor(init: Record<string, string> = {}) {
    Object.entries(init).forEach(([name, value]) => this.set(name, value));
  }
  has(name: string): boolean {
    return this.values.has(name.toLowerCase());
  }
  get(name: string): string | null {
    return this.values.get(name.toLowerCase()) ?? null;
  }
  set(name: string, value: string): void {
    this.values.set(name.toLowerCase(), value);
  }
  append(name: string, value: string): void {
    this.set(name, value);
  }
}
class FakeRequest {
  readonly method: string;
  readonly headers: FakeHeaders;
  constructor(
    readonly url: string,
    init: { method?: string; headers?: Record<string, string> } = {}
  ) {
    this.method = init.method ?? 'GET';
    this.headers = new FakeHeaders(init.headers);
  }
}
const page = globalThis as { Request?: unknown; Headers?: unknown };
page.Request ??= FakeRequest;
page.Headers ??= FakeHeaders;

/** A fetch that answers the notebooks API, the Jupyter server's rooms route and the cloud's door. */
const serving = (rooms: number | 'down') => {
  const calls: Call[] = [];
  const fetcher = jest.fn(async (input: unknown, init?: RequestInit) => {
    const made = input instanceof FakeRequest ? input : undefined;
    const url = made ? made.url : String(input);
    const method = made ? made.method : (init?.method ?? 'GET');
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({
      url,
      method,
      authorization:
        made?.headers.get('Authorization') ?? headers.Authorization,
    });
    if (
      method === 'PUT' &&
      url.startsWith(`${JUPYTER.url}/api/loro/session/`)
    ) {
      // The session of a path: the room it is in.
      return {
        ok: true,
        status: 200,
        json: async () => ({
          // JupyterLab's client adds a stamp to what must not be cached.
          roomId: `room-of-${url.split('/api/loro/session/')[1].split('?')[0]}`,
          format: 'json',
          type: 'notebook',
        }),
      } as Response;
    }
    if (url.startsWith(`${JUPYTER.url}/api/loro/session/`)) {
      if (rooms === 'down') {
        throw new TypeError('Failed to fetch');
      }
      return { ok: false, status: rooms } as Response;
    }
    if (url.startsWith(`${CLOUD}/api/spacer/v1/sync/notebook/`)) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          endpoint: '/api/spacer/v1/sync/ws',
          kind: 'notebook',
          token: 'room-token',
          access: 'update',
        }),
      } as Response;
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ content: nbformat }),
    } as unknown as Response;
  });
  globalThis.fetch = fetcher as unknown as typeof fetch;
  return calls;
};

const probes = (calls: Call[]) =>
  calls.filter(
    call => call.method === 'GET' && call.url.includes('/api/loro/session/')
  );

const request = (
  write?: (value: unknown) => Promise<void>,
  source = 'datalayer'
): OpenArtifactRequest => ({
  id: 'nb1',
  type: 'notebook',
  name: 'Churn analysis',
  location: { id: 's1', name: 'Research', handle: 'research' },
  source,
  content: { read: async () => nbformat, write },
});

/** Just enough editor for a save: a model that serializes. */
const editing = (path: string) => {
  const notebooks = new Map(notebookStore.getState().notebooks);
  notebooks.set(notebookIdOf(path), {
    adapter: { model: { toJSON: () => nbformat } },
  } as never);
  notebookStore.setState({ notebooks });
};

const original = globalThis.fetch;

beforeEach(async () => {
  forgetJupyterRooms();
  serving(404);
  configureNotebooks({ backendUrl: BACKEND });
  await closeNotebook();
  notebooksStore.setState({ content: undefined, openError: undefined });
});

afterEach(() => {
  globalThis.fetch = original;
});

describe('whether a Jupyter server serves notebook rooms', () => {
  it('is yes when the rooms route refuses the method, no when it is not found', async () => {
    const yes = serving(405);
    expect(await jupyterRooms(JUPYTER)).toBe('rooms');
    expect(probes(yes)).toEqual([
      {
        url: `${JUPYTER.url}/api/loro/session/`,
        method: 'GET',
        authorization: `token ${JUPYTER.token}`,
      },
    ]);
    forgetJupyterRooms();
    serving(404);
    expect(await jupyterRooms(JUPYTER)).toBe('none');
  });

  it('is asked once per server, whatever it answered', async () => {
    const calls = serving(404);
    await jupyterRooms(JUPYTER);
    await jupyterRooms(JUPYTER);
    await jupyterRooms({ ...JUPYTER });
    expect(probes(calls).length).toBe(1);
    // Another server is another question.
    await jupyterRooms({ url: 'http://127.0.0.1:9999', token: 'other' });
    expect(probes(calls).length).toBe(2);
  });

  it('is asked again of a server that could not be asked', async () => {
    const calls = serving('down');
    expect(await jupyterRooms(JUPYTER)).toBe('unreachable');
    expect(await jupyterRooms(JUPYTER)).toBe('unreachable');
    expect(probes(calls).length).toBe(2);
  });
});

describe('a notebook of the directory', () => {
  it('is in the room of the Jupyter server, by its path, when the server serves rooms', async () => {
    const calls = serving(405);
    configureNotebooks({ backendUrl: BACKEND, jupyter: JUPYTER });
    await openNotebook('analysis/sales.ipynb');
    expect(getNotebooksState().room).toEqual({
      kind: 'jupyter',
      path: 'analysis/sales.ipynb',
    });
    expect(getNotebooksState().noRoom).toBeUndefined();
    // The next notebook does not ask the server again.
    await openNotebook('other.ipynb');
    expect(getNotebooksState().room).toEqual({
      kind: 'jupyter',
      path: 'other.ipynb',
    });
    expect(probes(calls).length).toBe(1);
  });

  it('is in no room, and says to install the rooms, on a server without them', async () => {
    serving(404);
    configureNotebooks({ backendUrl: BACKEND, jupyter: JUPYTER });
    await openNotebook('a.ipynb');
    expect(getNotebooksState().room).toBeUndefined();
    expect(getNotebooksState().noRoom).toBe(NO_ROOM.noRooms);
    expect(NO_ROOM.noRooms).toContain('install jupyter-server-nbmodel');
  });

  it('is in no room, and no server is asked, on a page given no Jupyter server', async () => {
    const calls = serving(405);
    await openNotebook('a.ipynb');
    expect(getNotebooksState().room).toBeUndefined();
    expect(getNotebooksState().noRoom).toBe(NO_ROOM.noServer);
    expect(probes(calls)).toEqual([]);
  });

  it('in a room, is written by nothing here: Save and leaving send no file', async () => {
    const calls = serving(405);
    configureNotebooks({ backendUrl: BACKEND, jupyter: JUPYTER });
    await openNotebook('a.ipynb');
    editing('a.ipynb');
    notebooksStore.setState({ dirty: true });
    const entry = await saveOpenNotebook();
    expect(entry.path).toBe('a.ipynb');
    await closeNotebook();
    expect(calls.filter(call => call.method === 'PUT')).toEqual([]);
    expect(getNotebooksState().open).toBeUndefined();
    expect(getNotebooksState().room).toBeUndefined();
    expect(getNotebooksState().noRoom).toBeUndefined();
  });

  it('in no room, is still written by Save', async () => {
    const calls = serving(404);
    configureNotebooks({ backendUrl: BACKEND, jupyter: JUPYTER });
    await openNotebook('a.ipynb');
    editing('a.ipynb');
    await saveOpenNotebook().catch(() => undefined);
    expect(calls.filter(call => call.method === 'PUT').length).toBe(1);
  });
});

describe('a notebook of a space', () => {
  it('is in its room of the Datalayer cloud when somebody is signed in', async () => {
    configureNotebooks({ backendUrl: BACKEND, collaboration: signedIn });
    await openSpaceNotebook(request(async () => undefined));
    expect(getNotebooksState().open).toBe(`${SPACE_FOLDER}/nb1`);
    expect(getNotebooksState().room).toEqual({
      kind: 'datalayer',
      documentId: 'nb1',
    });
  });

  it('in its room, is not written back by Save nor by leaving', async () => {
    configureNotebooks({ backendUrl: BACKEND, collaboration: signedIn });
    const write = jest.fn(async () => undefined);
    await openSpaceNotebook(request(write));
    editing(`${SPACE_FOLDER}/nb1`);
    notebooksStore.setState({ dirty: true });
    await saveOpenNotebook();
    await closeNotebook();
    expect(write).not.toHaveBeenCalled();
  });

  it('is in no room, and says why, signed out or told of nobody', async () => {
    configureNotebooks({ backendUrl: BACKEND, collaboration: signedOut });
    await openSpaceNotebook(request(async () => undefined));
    expect(getNotebooksState().room).toBeUndefined();
    expect(getNotebooksState().noRoom).toBe(NO_ROOM.noCloud);
    await closeNotebook();
    configureNotebooks({ backendUrl: BACKEND });
    await openSpaceNotebook(request(async () => undefined));
    expect(getNotebooksState().noRoom).toBe(NO_ROOM.noCloud);
  });

  it('in no room, is still written back by Save', async () => {
    configureNotebooks({ backendUrl: BACKEND, collaboration: signedOut });
    const write = jest.fn(async () => undefined);
    await openSpaceNotebook(request(write));
    editing(`${SPACE_FOLDER}/nb1`);
    await saveOpenNotebook();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('is in no room when another keeper than Datalayer holds it', async () => {
    configureNotebooks({ backendUrl: BACKEND, collaboration: signedIn });
    await openSpaceNotebook(request(async () => undefined, 'elsewhere'));
    expect(getNotebooksState().noRoom).toBe(NO_ROOM.foreign);
  });
});

describe('an example', () => {
  it('is in no room, and says so', async () => {
    configureNotebooks({
      backendUrl: BACKEND,
      jupyter: JUPYTER,
      collaboration: signedIn,
    });
    await viewExample('getting-started.ipynb');
    expect(getNotebooksState().room).toBeUndefined();
    expect(getNotebooksState().noRoom).toBe(NO_ROOM.example);
  });
});

describe('the two connections of a split view', () => {
  const until = async (condition: () => boolean, ms = 3000): Promise<void> => {
    const start = Date.now();
    while (!condition()) {
      if (Date.now() - start > ms) {
        throw new Error('timed out');
      }
      await new Promise(resolve => setTimeout(resolve, 2));
    }
  };

  const providers: LoroCollaborationProvider[] = [];
  const joinOptions = {
    WebSocket: RoomSocket as never,
    presenceThrottleMs: 0,
  };

  /** One side: its provider, connected as the `Notebook` with this id would. */
  const side = async (second: boolean) => {
    const provider = createNotebookRoomProvider(
      { kind: 'datalayer', documentId: 'nb1' },
      { collaboration: signedIn, second, join: joinOptions }
    );
    providers.push(provider);
    const model = provider.createSharedModel();
    const id = notebookIdOf(`${SPACE_FOLDER}/nb1`);
    await provider.connect(model, second ? splitViewNotebookId(id) : id);
    return { provider, model };
  };

  const people = (model: { awareness: unknown }, self = false) =>
    collaboratorsOf(model.awareness as ICollaboratorsAwareness, { self });

  beforeEach(() => {
    resetRooms();
    seedRoom('nb1', { cells: cells(2) });
  });

  afterEach(() => {
    while (providers.length > 0) {
      providers.pop()!.dispose();
    }
  });

  it('are two connections to the one room, whatever the ids of their notebooks', async () => {
    const calls = serving(404);
    const first = await side(false);
    const second = await side(true);
    expect(second.provider).not.toBe(first.provider);
    expect(second.model).not.toBe(first.model);
    // The door of the notebook, asked once by each, as the person signed in.
    const doors = calls.filter(call => call.url.includes('/sync/notebook/'));
    expect(doors).toEqual([
      {
        url: `${CLOUD}/api/spacer/v1/sync/notebook/nb1`,
        method: 'GET',
        authorization: 'Bearer ada-token',
      },
      {
        url: `${CLOUD}/api/spacer/v1/sync/notebook/nb1`,
        method: 'GET',
        authorization: 'Bearer ada-token',
      },
    ]);
    expect(opened.length).toBe(2);
    expect(
      opened.every(url =>
        url.startsWith('wss://cloud.test/api/spacer/v1/sync/ws/notebook/nb1')
      )
    ).toBe(true);
    expect(first.model.cells.length).toBe(2);
    expect(second.model.cells.length).toBe(2);
  });

  it('are one person under two ids: each side lists itself, then the other', async () => {
    serving(404);
    const first = await side(false);
    const second = await side(true);
    const other = `${ada.id}${SPLIT_VIEW_ID_SUFFIX}`;
    await until(
      () =>
        people(first.model).length === 1 && people(second.model).length === 1
    );
    expect(people(first.model).map(each => each.id)).toEqual([other]);
    expect(people(second.model).map(each => each.id)).toEqual([ada.id]);
    expect(people(first.model, true).map(each => each.id)).toEqual([
      ada.id,
      other,
    ]);
    expect(people(second.model, true).map(each => each.id)).toEqual([
      other,
      ada.id,
    ]);
    // The same name and colour on both.
    expect(people(first.model)[0]).toMatchObject({
      name: ada.name,
      color: ada.color,
    });
  });

  it('what one side types reaches the other through the room', async () => {
    serving(404);
    const first = await side(false);
    const second = await side(true);
    second.model.cells[0].setSource('typed on the second side');
    await until(
      () => first.model.cells[0].getSource() === 'typed on the second side'
    );
  });

  it('the second side leaves alone: its connection closed, the first still joined', async () => {
    serving(404);
    const first = await side(false);
    const second = await side(true);
    await until(() => people(first.model).length === 1);
    second.provider.disconnect();
    expect(second.provider.status).toBe(CollaborationStatus.Disconnected);
    expect(second.provider.roomProvider).toBeNull();
    await until(() => people(first.model).length === 0);
    expect(first.provider.status).toBe(CollaborationStatus.Connected);
    first.model.cells[1].setSource('still editing');
    expect(first.model.cells[1].getSource()).toBe('still editing');
  });

  it('is of the person signed in: refused to nobody', () => {
    expect(() =>
      createNotebookRoomProvider(
        { kind: 'jupyter', path: 'a.ipynb' },
        { jupyter: JUPYTER, collaboration: signedOut, second: true }
      )
    ).toThrow(/Nobody is signed in/);
    expect(() =>
      createNotebookRoomProvider(
        { kind: 'datalayer', documentId: 'nb1' },
        { collaboration: signedOut }
      )
    ).toThrow(/Nobody is signed in to Datalayer/);
  });

  it('on the Jupyter server, are two connections to the room of the one path', async () => {
    const calls = serving(405);
    seedRoom('room-of-a.ipynb', { cells: cells(3) });
    const join = async (second: boolean, collaboration = signedIn) => {
      const provider = createNotebookRoomProvider(
        { kind: 'jupyter', path: 'a.ipynb' },
        { jupyter: JUPYTER, collaboration, second, join: joinOptions }
      );
      providers.push(provider);
      const model = provider.createSharedModel();
      const id = notebookIdOf('a.ipynb');
      // As the `Notebook` connects: its id, and no path of its own.
      await provider.connect(model, second ? splitViewNotebookId(id) : id, {
        path: undefined,
      });
      return { provider, model };
    };
    const first = await join(false);
    const second = await join(true);
    const sessions = calls.filter(call => call.method === 'PUT');
    expect(sessions.map(call => call.url.split('?')[0])).toEqual([
      `${JUPYTER.url}/api/loro/session/a.ipynb`,
      `${JUPYTER.url}/api/loro/session/a.ipynb`,
    ]);
    expect(opened.length).toBe(2);
    expect(
      opened.every(url =>
        url.startsWith(
          'ws://127.0.0.1:8888/api/loro/ws/notebook/room-of-a.ipynb'
        )
      )
    ).toBe(true);
    expect(first.model.cells.length).toBe(3);
    expect(second.model.cells.length).toBe(3);
    const other = `${ada.id}${SPLIT_VIEW_ID_SUFFIX}`;
    await until(
      () =>
        people(first.model).length === 1 && people(second.model).length === 1
    );
    expect(people(first.model, true).map(each => each.id)).toEqual([
      ada.id,
      other,
    ]);
    // Nobody signed in: the first side still joins, as this page.
    const visitor = await join(false, signedOut);
    expect(visitor.model.cells.length).toBe(3);
    expect(people(visitor.model, true)[0].name).toBe('Anonymous');
  });
});
