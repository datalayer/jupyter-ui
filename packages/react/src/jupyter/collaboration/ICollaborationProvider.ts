/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { YNotebook, type ISharedNotebook } from '@jupyter/ydoc';
import { WebsocketProvider } from 'y-websocket';
import { IDisposable } from '@lumino/disposable';
import { ISignal, Signal } from '@lumino/signaling';

/**
 * Collaboration provider connection status
 */
export enum CollaborationStatus {
  Disconnected = 'disconnected',
  Connecting = 'connecting',
  Connected = 'connected',
  Error = 'error',
}

/**
 * Events emitted by collaboration providers
 */
export interface ICollaborationProviderEvents {
  /**
   * Signal emitted when connection status changes
   */
  statusChanged: ISignal<ICollaborationProvider, CollaborationStatus>;
  /**
   * Signal emitted when an error occurs
   */
  errorOccurred: ISignal<ICollaborationProvider, Error>;
  /**
   * Signal emitted when synchronization state changes
   */
  syncStateChanged: ISignal<ICollaborationProvider, boolean>;
  /**
   * Signal emitted when the access to the document changes: `true` when it
   * may only be viewed
   */
  readOnlyChanged: ISignal<ICollaborationProvider, boolean>;
}

/**
 * Interface for collaboration providers
 *
 * This interface defines the contract that all collaboration providers must implement.
 * It provides a uniform way to connect to different collaboration backends while
 * maintaining the same API for the notebook components.
 *
 * A provider owns the kind of shared document its backend syncs: the
 * notebook asks it for the shared model (`createSharedModel`) and hands it
 * back to `connect`. Loro and Yjs differ there and nowhere else.
 */
export interface ICollaborationProvider extends IDisposable {
  /**
   * Provider type identifier
   */
  readonly type: string;

  /**
   * Current connection status
   */
  readonly status: CollaborationStatus;

  /**
   * Whether the provider is currently connected
   */
  readonly isConnected: boolean;

  /**
   * Whether the backend lets this connection view the document only
   *
   * The notebook is made read-only while it is `true`.
   */
  readonly readOnly: boolean;

  /**
   * Provider events
   */
  readonly events: ICollaborationProviderEvents;

  /**
   * Create the shared notebook model this provider syncs
   *
   * @returns An empty shared model, to give to `connect`
   */
  createSharedModel(): ISharedNotebook;

  /**
   * Connect to the collaboration service
   *
   * @param sharedModel - The shared notebook model, from `createSharedModel`
   * @param documentId - Document identifier
   * @param options - Additional connection options
   * @returns Promise that resolves when connected
   */
  connect(
    sharedModel: ISharedNotebook,
    documentId: string,
    options?: Record<string, any>
  ): Promise<void>;

  /**
   * Disconnect from the collaboration service
   */
  disconnect(): void;

  /**
   * Get the shared model
   *
   * @returns The shared model or null if not connected
   */
  getSharedModel(): ISharedNotebook | null;
}

/**
 * Abstract base class for the collaboration providers that sync a Yjs
 * notebook over a `y-websocket` connection
 *
 * It holds the status, the signals and the websocket provider.
 */
export abstract class CollaborationProviderBase implements ICollaborationProvider {
  protected _status: CollaborationStatus = CollaborationStatus.Disconnected;
  protected _provider: WebsocketProvider | null = null;
  protected _sharedModel: YNotebook | null = null;
  protected _statusChanged = new Signal<this, CollaborationStatus>(this);
  protected _errorOccurred = new Signal<this, Error>(this);
  protected _syncStateChanged = new Signal<this, boolean>(this);
  protected _readOnlyChanged = new Signal<this, boolean>(this);
  protected _isDisposed = false;

  constructor(public readonly type: string) {}

  get status(): CollaborationStatus {
    return this._status;
  }

  get isConnected(): boolean {
    return this._status === CollaborationStatus.Connected;
  }

  /**
   * A Yjs room has no view-only access: the host decides.
   */
  get readOnly(): boolean {
    return false;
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

  createSharedModel(): YNotebook {
    return new YNotebook();
  }

  abstract connect(
    sharedModel: YNotebook,
    documentId: string,
    options?: Record<string, any>
  ): Promise<void>;

  disconnect(): void {
    if (this._provider) {
      this._provider.disconnect();
      this._provider.destroy();
      this._provider = null;
    }
    this._sharedModel = null;
    this.setStatus(CollaborationStatus.Disconnected);
  }

  getProvider(): WebsocketProvider | null {
    return this._provider;
  }

  getSharedModel(): YNotebook | null {
    return this._sharedModel;
  }

  handleConnectionClose(event: CloseEvent): void {
    if (event.code > 1000) {
      console.error('Connection closed unexpectedly:', event);
      this.setStatus(CollaborationStatus.Error);
      this._errorOccurred.emit(new Error(`Connection closed: ${event.reason}`));
    }
  }

  handleSync(isSynced: boolean): void {
    this._syncStateChanged.emit(isSynced);
    if (isSynced) {
      this.setStatus(CollaborationStatus.Connected);
    }
  }

  dispose(): void {
    if (this._isDisposed) {
      return;
    }
    this.disconnect();
    Signal.clearData(this);
    this._isDisposed = true;
  }

  protected setStatus(status: CollaborationStatus): void {
    if (this._status !== status) {
      this._status = status;
      this._statusChanged.emit(status);
    }
  }
}
