/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { ISharedNotebook } from '@jupyter/ydoc';
import {
  jupyterServerRoom,
  LoroNotebookProvider,
  type LoroNotebookProviderOptions,
  type NotebookRoomAddress,
} from '@datalayer/loro-sync/jupyter';
import { LoroNotebook, toPresenceUser } from '@datalayer/nbmodel/jupyter';
import { ServerConnection, type ServiceManager } from '@jupyterlab/services';
import { Signal } from '@lumino/signaling';
import {
  CollaborationStatus,
  type ICollaborationProvider,
  type ICollaborationProviderEvents,
} from '../ICollaborationProvider';

/**
 * The type of the provider that syncs a Loro notebook with its room
 */
export const LORO_COLLABORATION_PROVIDER_TYPE = 'loro';

/**
 * Who the local user is in a room
 */
export type LoroCollaborationUser = LoroNotebookProviderOptions['user'];

/**
 * What a room resolver is told of the notebook to open
 */
export interface ILoroRoomRequest {
  /**
   * The notebook's identifier: the `id` of the `Notebook` component
   */
  documentId: string;
  /**
   * The notebook's path on the Jupyter server, when it has one
   */
  path?: string;
  /**
   * The settings of the Jupyter server the notebook runs on, when known
   */
  serverSettings?: ServerConnection.ISettings;
}

/**
 * Finds the room of a notebook
 *
 * It answers `{url, id, token?, readOnly?}`: the room is at
 * `<url>/notebook/<id>`. It is asked once per connection of the provider.
 */
export type LoroRoomResolver = (
  request: ILoroRoomRequest
) => NotebookRoomAddress | Promise<NotebookRoomAddress>;

/**
 * Configuration for the Loro collaboration provider
 */
export interface ILoroCollaborationConfig {
  /**
   * Where the notebook's room is
   *
   * Default: the room of the Jupyter server (`jupyter-server-nbmodel` with
   * its Loro backend), found by the notebook's path. A host with rooms of
   * its own passes a resolver, such as `datalayerRoom`.
   */
  room?: LoroRoomResolver;
  /**
   * The notebook's path on the Jupyter server
   *
   * The `path` given to `connect` comes first.
   */
  path?: string;
  /**
   * The Jupyter server
   *
   * Default: the server of the service manager given to `connect`.
   */
  serverSettings?: ServerConnection.ISettings;
  /**
   * Who the local user is
   *
   * Default: the identity the Jupyter server gives.
   */
  user?: LoroCollaborationUser;
  /**
   * Options of the room: presence throttle, reconnection delays
   */
  join?: LoroNotebookProviderOptions['join'];
}

/**
 * The room of a notebook on a Jupyter server: its session route answers it
 */
export const jupyterRoom: LoroRoomResolver = ({ path, serverSettings }) => {
  if (!path) {
    throw new Error(
      'Path is required to open a notebook on the Loro room of a Jupyter server. Provide it in the config or via connect options.'
    );
  }
  const settings = serverSettings ?? ServerConnection.makeSettings();
  return jupyterServerRoom({
    baseUrl: settings.baseUrl,
    wsUrl: settings.wsUrl,
    path,
    token: settings.token || undefined,
    // The server's own request: it sends the cookie and the XSRF token too.
    fetch: (url, init) => ServerConnection.makeRequest(url, init, settings),
  });
};

/**
 * Collaboration provider for Loro rooms
 *
 * The notebook's shared model is a `LoroNotebook`: text edits travel as
 * splices, the others' carets show in the cells, and a connection the room
 * lets view only makes the notebook read-only. It works with a Jupyter
 * server running `jupyter-server-nbmodel` (the default room) and with any
 * loro-sync room a resolver finds.
 */
export class LoroCollaborationProvider implements ICollaborationProvider {
  readonly type = LORO_COLLABORATION_PROVIDER_TYPE;

  private _config: ILoroCollaborationConfig;
  private _status = CollaborationStatus.Disconnected;
  private _provider: LoroNotebookProvider | null = null;
  private _sharedModel: LoroNotebook | null = null;
  private _connecting: Promise<void> | null = null;
  private _unfollow: Array<() => void> = [];
  private _isDisposed = false;
  private _statusChanged = new Signal<this, CollaborationStatus>(this);
  private _errorOccurred = new Signal<this, Error>(this);
  private _syncStateChanged = new Signal<this, boolean>(this);
  private _readOnlyChanged = new Signal<this, boolean>(this);

  constructor(config: ILoroCollaborationConfig = {}) {
    this._config = config;
  }

  get status(): CollaborationStatus {
    return this._status;
  }

  get isConnected(): boolean {
    return this._status === CollaborationStatus.Connected;
  }

  get readOnly(): boolean {
    return this._provider?.readOnly ?? false;
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }

  get events(): ICollaborationProviderEvents {
    return {
      statusChanged: this._statusChanged,
      errorOccurred: this._errorOccurred,
      syncStateChanged: this._syncStateChanged,
      readOnlyChanged: this._readOnlyChanged,
    };
  }

  /**
   * The provider of the room, once connecting: its `room` has the presence
   * and the traffic statistics
   */
  get roomProvider(): LoroNotebookProvider | null {
    return this._provider;
  }

  createSharedModel(): LoroNotebook {
    return new LoroNotebook();
  }

  getSharedModel(): LoroNotebook | null {
    return this._sharedModel;
  }

  /**
   * Join the notebook's room
   *
   * Resolves when the shared model holds what the room holds, so the
   * notebook is created with its cells; rejects when the room cannot be
   * found or joined.
   */
  async connect(
    sharedModel: ISharedNotebook,
    documentId: string,
    options?: Record<string, any>
  ): Promise<void> {
    if (this._isDisposed) {
      throw new Error('The Loro collaboration provider is disposed.');
    }
    if (!(sharedModel instanceof LoroNotebook)) {
      throw new Error(
        'The Loro collaboration provider syncs the shared model it creates: use createSharedModel().'
      );
    }
    if (this._sharedModel === sharedModel) {
      return this._connecting ?? Promise.resolve();
    }
    if (this._sharedModel) {
      // The notebook was rebuilt with a new shared model: the last one is the
      // notebook's, the room of the previous one is left.
      this.disconnect();
    }
    this._sharedModel = sharedModel;
    this._connecting = this._connect(sharedModel, documentId, options);
    return this._connecting;
  }

  disconnect(): void {
    this._unfollow.forEach(unfollow => unfollow());
    this._unfollow = [];
    const provider = this._provider;
    this._provider = null;
    this._sharedModel = null;
    this._connecting = null;
    provider?.dispose();
    this._setStatus(CollaborationStatus.Disconnected);
  }

  dispose(): void {
    if (this._isDisposed) {
      return;
    }
    this.disconnect();
    this._isDisposed = true;
    Signal.clearData(this);
  }

  private async _connect(
    sharedModel: LoroNotebook,
    documentId: string,
    options?: Record<string, any>
  ): Promise<void> {
    this._setStatus(CollaborationStatus.Connecting);
    const stillThis = () => this._sharedModel === sharedModel;
    let told: unknown = null;
    try {
      const serviceManager = options?.serviceManager as
        ServiceManager.IManager | undefined;
      const request: ILoroRoomRequest = {
        documentId,
        path: options?.path || this._config.path,
        serverSettings:
          this._config.serverSettings ?? serviceManager?.serverSettings,
      };
      const resolve = this._config.room ?? jupyterRoom;
      const user = await this._user(serviceManager);
      if (!stillThis()) {
        return;
      }
      const provider = new LoroNotebookProvider({
        notebook: sharedModel,
        user,
        room: () => resolve(request),
        join: this._config.join,
      });
      this._provider = provider;
      this._unfollow = [
        provider.on('status', status => {
          if (status === 'connected') {
            // Told once the room has synced, below.
            return;
          }
          this._setStatus(
            status === 'connecting'
              ? CollaborationStatus.Connecting
              : provider.error
                ? CollaborationStatus.Error
                : CollaborationStatus.Disconnected
          );
        }),
        provider.on('synced', synced => {
          if (synced) {
            this._setStatus(CollaborationStatus.Connected);
          }
          this._syncStateChanged.emit(synced);
        }),
        provider.on('readOnly', readOnly => {
          this._readOnlyChanged.emit(readOnly);
        }),
        provider.on('error', error => {
          told = error;
          this._errorOccurred.emit(
            error instanceof Error
              ? error
              : new Error(`${error.code}: ${error.message}`)
          );
        }),
        this._followUser(provider, serviceManager),
      ];
      await provider.ready;
    } catch (error) {
      if (!stillThis()) {
        // Another shared model took the provider meanwhile, or it was
        // disconnected: this attempt has nothing left to say.
        return;
      }
      // Left ready for another attempt, and saying why this one failed.
      this.disconnect();
      this._setStatus(CollaborationStatus.Error);
      if (error !== told) {
        this._errorOccurred.emit(
          error instanceof Error ? error : new Error(String(error))
        );
      }
      throw error;
    }
  }

  /** Who joins the room: the configured user, or the server's identity. */
  private async _user(
    serviceManager: ServiceManager.IManager | undefined
  ): Promise<LoroCollaborationUser> {
    if (this._config.user) {
      return this._config.user;
    }
    // Not every service manager has a user manager: a sandbox's has none.
    const users = serviceManager?.user;
    if (users) {
      await users.ready;
    }
    return toPresenceUser(users?.identity ?? {});
  }

  /** The server's identity is followed, unless the host named the user. */
  private _followUser(
    provider: LoroNotebookProvider,
    serviceManager: ServiceManager.IManager | undefined
  ): () => void {
    const users = serviceManager?.user;
    if (this._config.user || !users) {
      return () => undefined;
    }
    const onUserChanged = () => {
      if (users.identity) {
        provider.room?.presence.setUser(toPresenceUser(users.identity));
      }
    };
    users.userChanged.connect(onUserChanged);
    return () => {
      users.userChanged.disconnect(onUserChanged);
    };
  }

  private _setStatus(status: CollaborationStatus): void {
    if (this._status !== status) {
      this._status = status;
      this._statusChanged.emit(status);
    }
  }
}

export default LoroCollaborationProvider;
