/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { ISessionContext } from '@jupyterlab/apputils';
import type { Session } from '@jupyterlab/services';
import { find } from '@lumino/algorithm';

/** What `connectRunningKernelOnInitialize` needs to know. */
export type IConnectRunningKernelOptions = {
  /** The id of the kernel whose running session the context connects to. */
  kernelId: () => string | undefined;
  /** The session model to connect with, from the running one. */
  model?: (running: Session.IModel) => Session.IModel;
  /** Told the session connection before the context takes it. */
  onSession?: (session: Session.ISessionConnection) => void;
};

/**
 * Make `sessionContext.initialize()` connect to the running session of a
 * kernel, by the kernel's id, where JupyterLab looks for a session by path.
 *
 * TODO we should implement our own thing rather this JavaScript patch.
 */
export function connectRunningKernelOnInitialize(
  sessionContext: ISessionContext,
  options: IConnectRunningKernelOptions
): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const context = sessionContext as any;
  const running = (): Session.IModel | undefined => {
    const kernelId = options.kernelId() ?? '';
    return find(sessionContext.sessionManager.running(), item => {
      return item.kernel?.id === kernelId;
    });
  };
  context._initialize = async (): Promise<boolean> => {
    const manager = sessionContext.sessionManager;
    await manager.ready;
    /*
     * The component may be unmounted, and its context disposed, during any of
     * the waits: a disposed context takes no session (it throws `Disposed`),
     * so it stops here, with nothing asked and nothing connected.
     */
    if (sessionContext.isDisposed) {
      return false;
    }
    // The manager most often knows the session already (it started it, or it
    // polled since): the server is asked only when it does not.
    let model = running();
    if (!model) {
      await manager.refreshRunning();
      if (sessionContext.isDisposed) {
        return false;
      }
      model = running();
    }
    if (model) {
      try {
        const session = manager.connectTo({
          model: options.model ? options.model(model) : model,
          kernelConnectionOptions: {
            handleComms: true,
          },
        });
        options.onSession?.(session);
        context._handleNewSession(session);
      } catch (err) {
        void context._handleSessionError(err);
        return Promise.reject(err);
      }
    }
    return await context._startIfNecessary();
  };
}
