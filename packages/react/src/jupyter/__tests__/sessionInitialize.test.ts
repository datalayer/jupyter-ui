/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/*
 * A notebook or a cell unmounted while its session context initializes: the
 * context is disposed between two answers of the server, and must then stop
 * quietly. It used to go on, connect a session, and reject with `Disposed`.
 */

import { SessionContext } from '@jupyterlab/apputils/lib/sessioncontext';
import { PromiseDelegate } from '@lumino/coreutils';
import { connectRunningKernelOnInitialize } from '../kernel/sessionInitialize';

const running = {
  id: 'session-1',
  name: 'nb',
  path: 'nb.ipynb',
  type: 'notebook',
  kernel: { id: 'kernel-1', name: 'python3' },
};

/** A session manager whose answers the test gives, and a context on it. */
const setup = (known: boolean = false) => {
  const ready = new PromiseDelegate<void>();
  const refreshed = new PromiseDelegate<void>();
  let models: unknown[] = known ? [running] : [];
  const manager = {
    ready: ready.promise,
    refreshRunning: jest.fn(() => refreshed.promise),
    running: () => models[Symbol.iterator](),
    connectTo: jest.fn(() => ({ kernel: { handleComms: true } })),
  };
  const sessionContext = new SessionContext({
    sessionManager: manager as any,
    specsManager: {} as any,
    path: 'other.ipynb',
    kernelPreference: { id: 'kernel-1', shouldStart: false },
  });
  const taken = jest
    .spyOn(sessionContext as any, '_handleNewSession')
    .mockImplementation(function (this: SessionContext) {
      if (this.isDisposed) {
        throw new Error('Disposed');
      }
    });
  const failed = jest
    .spyOn(sessionContext as any, '_handleSessionError')
    .mockImplementation(async () => undefined);
  connectRunningKernelOnInitialize(sessionContext, {
    kernelId: () => 'kernel-1',
    model: model => ({ ...model, path: 'mine.ipynb' }),
  });
  return {
    sessionContext,
    manager,
    taken,
    failed,
    ready,
    refreshed,
    answer: () => {
      models = [running];
      refreshed.resolve();
    },
  };
};

describe('a session context that connects to a running kernel', () => {
  it('connects to the session of its kernel', async () => {
    const { sessionContext, manager, taken, ready, answer } = setup();
    const initialized = sessionContext.initialize();
    ready.resolve();
    answer();
    await expect(initialized).resolves.toBe(false);
    expect(manager.connectTo).toHaveBeenCalledTimes(1);
    expect(manager.connectTo).toHaveBeenCalledWith({
      model: { ...running, path: 'mine.ipynb' },
      kernelConnectionOptions: { handleComms: true },
    });
    expect(taken).toHaveBeenCalledTimes(1);
  });

  it('does not ask the server for a session it already knows', async () => {
    const { sessionContext, manager, taken, ready } = setup(true);
    const initialized = sessionContext.initialize();
    ready.resolve();
    await expect(initialized).resolves.toBe(false);
    expect(manager.refreshRunning).not.toHaveBeenCalled();
    expect(taken).toHaveBeenCalledTimes(1);
  });

  it('disposed while the manager gets ready: stops, asks and connects nothing', async () => {
    const { sessionContext, manager, taken, failed, ready } = setup();
    const initialized = sessionContext.initialize();
    sessionContext.dispose();
    ready.resolve();
    await expect(initialized).resolves.toBe(false);
    expect(manager.refreshRunning).not.toHaveBeenCalled();
    expect(manager.connectTo).not.toHaveBeenCalled();
    expect(taken).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });

  it('disposed while the sessions are asked: stops, connects nothing', async () => {
    const { sessionContext, manager, taken, failed, ready, answer } = setup();
    const initialized = sessionContext.initialize();
    ready.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(manager.refreshRunning).toHaveBeenCalledTimes(1);
    sessionContext.dispose();
    answer();
    await expect(initialized).resolves.toBe(false);
    expect(manager.connectTo).not.toHaveBeenCalled();
    expect(taken).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });
});
