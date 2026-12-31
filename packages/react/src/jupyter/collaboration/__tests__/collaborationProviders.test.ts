/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Which provider a notebook collaborates through, and what the Loro one
 * does: Loro unless Yjs is asked for, each with the shared model of its
 * backend; the Loro provider joins the room a resolver finds, says when the
 * notebook holds what the room holds and whether it may only be viewed.
 */

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { YNotebook } from '@jupyter/ydoc';
import { LoroNotebook } from '@datalayer/nbmodel/jupyter';
import {
  CollaborationStatus,
  createCollaborationProvider,
  datalayerRoom,
  DEFAULT_COLLABORATION_BACKEND,
  jupyterRoom,
  JupyterCollaborationProvider,
  LoroCollaborationProvider,
  NoOpCollaborationProvider,
  type ICollaborationProvider,
} from '..';
import { cells, opened, resetRooms, RoomSocket, seedRoom } from './roomSocket';

const ada = { id: 'ada', name: 'Ada Lovelace', color: '#8250df' };
const grace = { id: 'grace', name: 'Grace Hopper', color: '#bf3989' };

const until = async (condition: () => boolean, ms = 3000): Promise<void> => {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > ms) {
      throw new Error('timed out');
    }
    await new Promise(resolve => setTimeout(resolve, 2));
  }
};

/** A Loro provider on the rooms of this test, with what it told. */
const loro = (
  config: ConstructorParameters<typeof LoroCollaborationProvider>[0] = {}
) => {
  const requests: unknown[] = [];
  const provider = new LoroCollaborationProvider({
    user: ada,
    room: request => {
      requests.push(request);
      return { url: 'ws://rooms.test/sync/ws', id: request.documentId };
    },
    join: { WebSocket: RoomSocket as any, presenceThrottleMs: 0 },
    ...config,
  });
  const told = {
    status: [] as CollaborationStatus[],
    synced: [] as boolean[],
    readOnly: [] as boolean[],
    errors: [] as string[],
  };
  provider.events.statusChanged.connect((_, status) =>
    told.status.push(status)
  );
  provider.events.syncStateChanged.connect((_, synced) =>
    told.synced.push(synced)
  );
  provider.events.readOnlyChanged.connect((_, readOnly) =>
    told.readOnly.push(readOnly)
  );
  provider.events.errorOccurred.connect((_, error) =>
    told.errors.push(error.message)
  );
  providers.push(provider);
  return { provider, told, requests };
};

const providers: ICollaborationProvider[] = [];

beforeEach(() => {
  resetRooms();
});

afterEach(() => {
  while (providers.length > 0) {
    providers.pop()!.dispose();
  }
});

describe('the collaboration backend', () => {
  it('is Loro unless Yjs is asked for', () => {
    expect(DEFAULT_COLLABORATION_BACKEND).toBe('loro');
    const byDefault = createCollaborationProvider();
    const asked = createCollaborationProvider({
      backend: 'loro',
      path: 'a.ipynb',
    });
    const yjs = createCollaborationProvider({
      backend: 'yjs',
      path: 'a.ipynb',
    });
    providers.push(byDefault, asked, yjs);
    expect(byDefault).toBeInstanceOf(LoroCollaborationProvider);
    expect(byDefault.type).toBe('loro');
    expect(asked).toBeInstanceOf(LoroCollaborationProvider);
    expect(yjs).toBeInstanceOf(JupyterCollaborationProvider);
    expect(yjs.type).toBe('jupyter');
    expect(() =>
      createCollaborationProvider({ backend: 'automerge' } as any)
    ).toThrow(/Unknown collaboration backend "automerge"/);
  });

  it('each provider gives the shared model of its backend', () => {
    const loroProvider = createCollaborationProvider();
    const yjs = createCollaborationProvider({ backend: 'yjs' });
    const none = new NoOpCollaborationProvider();
    providers.push(loroProvider, yjs, none);
    const loroModel = loroProvider.createSharedModel();
    const yjsModel = yjs.createSharedModel();
    const noneModel = none.createSharedModel();
    expect(loroModel).toBeInstanceOf(LoroNotebook);
    expect(yjsModel).toBeInstanceOf(YNotebook);
    expect(noneModel).toBeInstanceOf(YNotebook);
    // A Yjs room has no view-only access.
    expect(yjs.readOnly).toBe(false);
    expect(typeof yjs.events.readOnlyChanged.connect).toBe('function');
    loroModel.dispose();
    yjsModel.dispose();
    noneModel.dispose();
  });
});

describe('the Loro collaboration provider', () => {
  it('joins the room and resolves once the notebook holds what the room holds', async () => {
    seedRoom('nb-1', { cells: cells(3) });
    const { provider, told, requests } = loro({ path: 'configured.ipynb' });
    const sharedModel = provider.createSharedModel();
    const serverSettings = { baseUrl: 'http://localhost:8888/' };
    expect(provider.isConnected).toBe(false);
    await provider.connect(sharedModel, 'nb-1', {
      path: 'given.ipynb',
      serviceManager: { serverSettings },
    });
    // The notebook is created with its cells: nothing is synced afterwards.
    expect(sharedModel.cells.map(cell => cell.getSource())).toEqual([
      'x = 0',
      'x = 1',
      'x = 2',
    ]);
    expect(provider.isConnected).toBe(true);
    expect(provider.getSharedModel()).toBe(sharedModel);
    expect(provider.readOnly).toBe(false);
    expect(told.status).toEqual([
      CollaborationStatus.Connecting,
      CollaborationStatus.Connected,
    ]);
    expect(told.synced).toEqual([true]);
    expect(told.readOnly).toEqual([]);
    // The resolver is told which notebook: the path given to connect comes first.
    expect(requests).toEqual([
      { documentId: 'nb-1', path: 'given.ipynb', serverSettings },
    ]);
    expect(opened).toEqual(['ws://rooms.test/sync/ws/notebook/nb-1']);
    expect(provider.roomProvider!.room!.presence.getUser()).toEqual(ada);

    provider.disconnect();
    expect(provider.status).toBe(CollaborationStatus.Disconnected);
    expect(provider.getSharedModel()).toBeNull();
    expect(provider.roomProvider).toBeNull();
    // The notebook keeps what it holds.
    expect(sharedModel.cells).toHaveLength(3);
    sharedModel.dispose();
  });

  it('two providers on one room: an edit, an output and who is here travel', async () => {
    seedRoom('pair', { cells: cells(1) });
    const first = loro().provider;
    const second = loro({ user: grace }).provider;
    const a = first.createSharedModel();
    const b = second.createSharedModel();
    await Promise.all([first.connect(a, 'pair'), second.connect(b, 'pair')]);
    a.cells[0].updateSource(4, 5, '42');
    (a.cells[0] as any).setOutputs([
      { output_type: 'stream', name: 'stdout', text: '42\n' },
    ]);
    await until(() => b.cells[0].getSource() === 'x = 42');
    await until(() => (b.cells[0] as any).getOutputs().length === 1);
    expect((b.cells[0] as any).getOutputs()).toEqual([
      { output_type: 'stream', name: 'stdout', text: '42\n' },
    ]);
    // Each sees the other through the awareness JupyterLab reads.
    await until(
      () =>
        a.awareness.getStates().size === 2 && b.awareness.getStates().size === 2
    );
    const names = (model: LoroNotebook) =>
      Array.from(model.awareness.getStates().values())
        .map(state => (state as any).user.display_name)
        .sort();
    expect(names(a)).toEqual(['Ada Lovelace', 'Grace Hopper']);
    expect(names(b)).toEqual(['Ada Lovelace', 'Grace Hopper']);
    a.dispose();
    b.dispose();
  });

  it('a viewer’s notebook is read-only', async () => {
    seedRoom('guarded', { cells: cells(1) });
    const { provider, told } = loro({
      room: ({ documentId }) => ({
        url: 'ws://rooms.test/sync/ws',
        id: documentId,
        token: 'reader',
      }),
    });
    const sharedModel = provider.createSharedModel();
    await provider.connect(sharedModel, 'guarded');
    expect(provider.readOnly).toBe(true);
    expect(told.readOnly).toEqual([true]);
    sharedModel.dispose();
  });

  it('takes the server’s identity when no user is given, and follows it', async () => {
    seedRoom('who', { cells: cells(1) });
    const { provider } = loro({ user: undefined });
    const slots = new Set<() => void>();
    const users = {
      ready: Promise.resolve(),
      identity: {
        username: 'grace',
        name: 'Grace',
        display_name: 'Grace Hopper',
        color: '#bf3989',
      },
      userChanged: {
        connect: (slot: () => void) => slots.add(slot),
        disconnect: (slot: () => void) => slots.delete(slot),
      },
    };
    const sharedModel = provider.createSharedModel();
    await provider.connect(sharedModel, 'who', {
      serviceManager: { user: users },
    });
    const presence = provider.roomProvider!.room!.presence;
    expect(presence.getUser()).toMatchObject({
      id: 'grace',
      name: 'Grace Hopper',
      color: '#bf3989',
    });
    users.identity = { ...users.identity, display_name: 'Rear Admiral Hopper' };
    slots.forEach(slot => slot());
    expect(presence.getUser().name).toBe('Rear Admiral Hopper');
    provider.disconnect();
    expect(slots.size).toBe(0);
    sharedModel.dispose();
  });

  it('a room that refuses says why and leaves the provider ready for another attempt', async () => {
    seedRoom('later', { cells: cells(2) });
    let token: string | undefined = 'nope';
    const { provider, told } = loro({
      room: ({ documentId }) => ({
        url: 'ws://rooms.test/sync/ws',
        id: documentId,
        token,
      }),
    });
    const refused = provider.createSharedModel();
    await expect(provider.connect(refused, 'later')).rejects.toMatchObject({
      fatal: true,
    });
    expect(provider.status).toBe(CollaborationStatus.Error);
    expect(told.errors).toHaveLength(1);
    expect(provider.getSharedModel()).toBeNull();
    token = undefined;
    const sharedModel = provider.createSharedModel();
    await provider.connect(sharedModel, 'later');
    expect(provider.isConnected).toBe(true);
    expect(sharedModel.cells).toHaveLength(2);
    refused.dispose();
    sharedModel.dispose();
  });

  it('a notebook rebuilt with a new shared model takes the provider', async () => {
    seedRoom('rebuilt', { cells: cells(2) });
    const { provider } = loro();
    const stale = provider.createSharedModel();
    // As a component mounted twice does: the first connection is not awaited.
    const first = provider.connect(stale, 'rebuilt');
    const sharedModel = provider.createSharedModel();
    await provider.connect(sharedModel, 'rebuilt');
    await first;
    expect(provider.getSharedModel()).toBe(sharedModel);
    expect(provider.isConnected).toBe(true);
    expect(sharedModel.cells).toHaveLength(2);
    expect(stale.cells).toHaveLength(0);
    // Connecting the same model again is the same connection.
    await provider.connect(sharedModel, 'rebuilt');
    // The stale model never reached the room.
    expect(opened.filter(url => url.endsWith('/rebuilt'))).toHaveLength(1);
    stale.dispose();
    sharedModel.dispose();
  });

  it('syncs only the shared model it creates', async () => {
    const { provider } = loro();
    const yjs = new YNotebook();
    await expect(provider.connect(yjs, 'nb')).rejects.toThrow(
      /use createSharedModel\(\)/
    );
    yjs.dispose();
    provider.dispose();
    await expect(
      provider.connect(provider.createSharedModel(), 'nb')
    ).rejects.toThrow(/disposed/);
  });

  it('opens 1,000 cells with one snapshot and nothing per cell', async () => {
    seedRoom('big', { cells: cells(1000) });
    const { provider } = loro();
    const sharedModel = provider.createSharedModel();
    let changes = 0;
    sharedModel.changed.connect(() => changes++);
    const start = performance.now();
    await provider.connect(sharedModel, 'big');
    const elapsed = performance.now() - start;
    const stats = provider.roomProvider!.room!.stats;
    expect(sharedModel.cells).toHaveLength(1000);
    // The sync request, the presence request and the presence: the same for
    // any number of cells, and nothing written to the room by opening it.
    expect(stats.framesSent).toBe(3);
    expect(stats.updatesSent).toBe(0);
    expect(stats.snapshotsReceived).toBe(1);
    expect(stats.updatesReceived).toBe(0);
    expect(changes).toBeLessThanOrEqual(4);
    const before = stats.framesSent;
    const bytesBefore = stats.bytesSent;
    const received = stats.framesReceived;
    sharedModel.cells[500].updateSource(0, 0, '#');
    await until(() => provider.roomProvider!.room!.stats.framesSent > before);
    const after = provider.roomProvider!.room!.stats;
    // One edit is one update. loro-sync 2.4.0 and later then ask the server,
    // in a 5-byte frame, to confirm it holds the edit (`room.pending`): one
    // request at a time, whatever the number of edits.
    expect(after.updatesSent).toBe(1);
    expect(after.framesSent - before).toBeLessThanOrEqual(2);
    expect(after.bytesSent - bytesBefore).toBeLessThan(200);
    // eslint-disable-next-line no-console
    console.log(
      `[bench] LoroCollaborationProvider: 1000 cells open in ${elapsed.toFixed(1)} ms, ${before} frames sent, ${received} received, ${changes} change(s) told`
    );
    expect(elapsed).toBeLessThan(3000);
    sharedModel.dispose();
  });
});

describe('where the room is', () => {
  it('a Jupyter server needs the notebook’s path', () => {
    expect(() => jupyterRoom({ documentId: 'nb' })).toThrow(/Path is required/);
  });

  it('the Datalayer cloud: the door answers the room, asked as the user', async () => {
    const calls: Array<{ url: string; authorization: string }> = [];
    let tokens = 0;
    const request = jest.fn(async (url: any, init: any) => {
      calls.push({
        url: String(url),
        authorization: init.headers.Authorization,
      });
      return new Response(
        JSON.stringify({
          endpoint: '/api/spacer/v1/sync/ws/notebook/01NOTEBOOK',
          kind: 'notebook',
          token: `room-token-${calls.length}`,
          access: 'view',
        })
      );
    });
    const resolve = datalayerRoom({
      runUrl: 'https://cloud.example/',
      token: () => `user-token-${++tokens}`,
      fetch: request as any,
    });
    const address = await resolve({ documentId: '01NOTEBOOK' });
    expect(calls).toEqual([
      {
        url: 'https://cloud.example/api/spacer/v1/sync/notebook/01NOTEBOOK',
        authorization: 'Bearer user-token-1',
      },
    ]);
    expect(address).toMatchObject({
      url: 'wss://cloud.example/api/spacer/v1/sync/ws',
      id: '01NOTEBOOK',
      readOnly: true,
    });
    const token = address.token as () => Promise<string>;
    // The first connection uses the answer that found the room; a reconnection asks again.
    expect(await token()).toBe('room-token-1');
    expect(await token()).toBe('room-token-2');
    expect(calls).toHaveLength(2);
    expect(calls[1].authorization).toBe('Bearer user-token-2');
  });

  it('the Datalayer cloud: a notebook the user may not open is refused', async () => {
    const resolve = datalayerRoom({
      runUrl: 'https://cloud.example',
      token: 't',
      fetch: (async () => new Response('', { status: 403 })) as any,
    });
    await expect(resolve({ documentId: '01SECRET' })).rejects.toThrow(
      /01SECRET cannot be opened for collaboration \(403\)/
    );
  });
});
