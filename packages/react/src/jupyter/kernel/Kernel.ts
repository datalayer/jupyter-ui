/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { IOutputAreaModel } from '@jupyterlab/outputarea';
import {
  Kernel as JupyterKernel,
  KernelMessage,
  KernelSpec,
  Session,
} from '@jupyterlab/services';
import { ConnectionStatus } from '@jupyterlab/services/lib/kernel/kernel';
import { ISessionConnection } from '@jupyterlab/services/lib/session/session';
import { find } from '@lumino/algorithm';
import { PromiseDelegate } from '@lumino/coreutils';
import { getCookie, newUuid } from '../../utils/Utils';
import KernelExecutor, {
  IExecutionPhaseOutput,
  IOPubMessageHook,
  ShellMessageHook,
} from './KernelExecutor';

const JUPYTER_REACT_PATH_COOKIE_NAME = 'jupyter-react-kernel-path';

/**
 * Jupyter Kernel handler
 */
import {
  DEFAULT_VARIANT,
  assertVariant,
  reactiveGraph,
  type IReactiveGraph,
  type JupyterVariant,
} from '../variant';

export class Kernel {
  private _clientId: string;
  private _connectionStatus: ConnectionStatus;
  private _id: string;
  private _info?: KernelMessage.IInfoReply;
  private _kernelConnection: JupyterKernel.IKernelConnection | null;
  private _kernelManager: JupyterKernel.IManager;
  private _kernelName: string;
  private _kernelSpecManager: KernelSpec.IManager;
  private _kernelSpecName: string;
  private _kernelType: string;
  private _path: string;
  private _ready: PromiseDelegate<void>;
  private _session: ISessionConnection;
  private _sessionId: string;
  private _sessionManager: Session.IManager;
  private _variant: JupyterVariant;

  public constructor(props: Kernel.IKernelProps) {
    const {
      kernelManager,
      kernelName,
      kernelType,
      kernelspecsManager,
      kernelSpecName,
      kernelModel,
      path,
      sessionManager,
      variant,
    } = props;
    assertVariant(variant);
    this._variant = variant ?? DEFAULT_VARIANT;
    this._kernelSpecManager = kernelspecsManager;
    this._kernelManager = kernelManager;
    this._kernelName = kernelName;
    this._kernelType = kernelType ?? 'notebook';
    this._kernelSpecName = kernelSpecName;
    this._sessionManager = sessionManager;
    this._ready = new PromiseDelegate();
    this.requestKernel(kernelModel, path);
  }

  private async requestKernel(
    kernelModel?: JupyterKernel.IModel,
    propsPath?: string
  ): Promise<void> {
    await this._kernelManager.ready;
    await this._sessionManager.ready;
    if (kernelModel) {
      await this._kernelManager.refreshRunning();
      const runningKernels = Array.from(this.kernelManager.running());
      const existingKernelModel = find(runningKernels, model => {
        return kernelModel.id === model.id;
      });
      if (existingKernelModel) {
        const path = 'kernel-' + kernelModel.id;
        this._path = path;
        this._session = await this._sessionManager.startNew(
          {
            name: existingKernelModel.name,
            path: path,
            type: 'notebook',
            kernel: existingKernelModel as Partial<
              JupyterKernel.IModel &
                Omit<JupyterKernel.IKernelOptions, 'kernelType'>
            >,
          },
          {
            kernelConnectionOptions: {
              handleComms: true,
            },
          }
        );
      } else {
        return;
      }
    } else {
      let path = propsPath ?? getCookie(this.cookieName);
      if (!path) {
        path = 'path-' + newUuid();
        document.cookie = this.cookieName + '=' + path;
      }
      this._path = path;
      try {
        this._session = await this._sessionManager.startNew(
          {
            name: this._kernelName,
            path: this._path,
            type: this._kernelType,
            kernel: {
              name: this._kernelSpecName,
            },
          },
          {
            kernelConnectionOptions: {
              handleComms: true,
            },
          }
        );
      } catch (error) {
        console.error('Failed to start new kernel session:', error);
        return;
      }
    }
    this._kernelConnection = this._session.kernel;
    const updateConnectionStatus = () => {
      if (this._connectionStatus === 'connected') {
        this._clientId = this._session.kernel!.clientId;
        this._id = this._session.kernel!.id;
        this._ready.resolve();
      }
    };
    if (this._kernelConnection) {
      this._sessionId = this._session.id;
      this._connectionStatus = this._kernelConnection.connectionStatus;
      updateConnectionStatus();
      this._kernelConnection.connectionStatusChanged.connect(
        (_, connectionStatus) => {
          this._connectionStatus = connectionStatus;
          updateConnectionStatus();
        }
      );
      this._kernelConnection.info.then(info => {
        this._info = info;
      });
      void this.restoreStatus();
    }
  }

  /**
   * Learn the state of a kernel that was already running.
   *
   * A connection starts on `unknown` and is moved by the status messages the
   * kernel broadcasts. A kernel that is already idle broadcasts nothing, so a
   * connection made to one — an existing kernel assigned to a notebook, or a
   * page that comes back — would read `unknown` until something happens to
   * it: the indicator says the kernel is in an unknown state, and everything
   * that waits for it waits for nothing.
   *
   * The server knows the state, and answers it on the kernel model. It is
   * written on the connection through the same path the status messages take;
   * `_updateStatus` is internal, and it is the only way in — the front end of
   * `jupyter-server-nbmodel` restores a refreshed page the same way.
   */
  protected async restoreStatus(): Promise<void> {
    const connection = this._kernelConnection as
      | (JupyterKernel.IKernelConnection & {
          _updateStatus?: (status: JupyterKernel.Status) => void;
        })
      | null;
    if (!connection?._updateStatus || connection.status !== 'unknown') {
      return;
    }
    try {
      await this._kernelManager.refreshRunning();
      const model = find(
        Array.from(this._kernelManager.running()),
        running => running.id === connection.id
      );
      const status = model?.execution_state as JupyterKernel.Status | undefined;
      // Between the request and its answer the kernel may have said what it
      // is doing; what it said itself is never overwritten.
      if (status && connection.status === 'unknown') {
        connection._updateStatus(status);
      }
    } catch (reason) {
      console.warn('Failed to read the state of the kernel.', reason);
    }
  }

  get clientId(): string {
    return this._clientId;
  }

  get connection(): JupyterKernel.IKernelConnection | null {
    return this._kernelConnection;
  }

  get cookieName(): string {
    return JUPYTER_REACT_PATH_COOKIE_NAME + '_' + this._kernelSpecName;
  }

  get id(): string {
    return this._id;
  }

  get info(): KernelMessage.IInfoReply | undefined {
    return this._info;
  }

  get kernelManager(): JupyterKernel.IManager {
    return this._kernelManager;
  }

  get kernelSpecManager(): KernelSpec.IManager {
    return this._kernelSpecManager;
  }

  get path(): string {
    return this._path;
  }

  get ready(): Promise<void> {
    return this._ready.promise;
  }

  get sessionId(): string {
    return this._sessionId;
  }

  get session(): ISessionConnection {
    return this._session;
  }

  /** Which notebook semantics this kernel follows: `jupyter`, or a registered variant. */
  get variant(): JupyterVariant {
    return this._variant;
  }

  /**
   * The reactive graph of this kernel's variant: the cells registered on it
   * and how they re-run each other. One per connection, shared by every
   * component on the kernel; `undefined` for the default variant, and until
   * the kernel is connected.
   */
  get reactive(): IReactiveGraph | undefined {
    return this._kernelConnection
      ? reactiveGraph(this._variant, this._kernelConnection)
      : undefined;
  }

  get sessionManager(): Session.IManager {
    return this._sessionManager;
  }

  /**
   * Execute a code snippet
   *
   * @param code The code snippet
   * @param options Callbacks on IOPub messages and on reply message,
   *  outputs model to populate and execution options
   * @returns The kernel executor
   */
  execute(
    code: string,
    {
      model,
      iopubMessageHooks = [],
      shellMessageHooks = [],
      silent,
      stopOnError,
      storeHistory,
      allowStdin,
      suppressCodeExecutionErrors = false,
      onExecutionPhaseChanged,
    }: {
      model?: IOutputAreaModel;
      iopubMessageHooks?: IOPubMessageHook[];
      shellMessageHooks?: ShellMessageHook[];
      silent?: boolean;
      stopOnError?: boolean;
      storeHistory?: boolean;
      allowStdin?: boolean;
      suppressCodeExecutionErrors?: boolean;
      onExecutionPhaseChanged?: (phaseOutput: IExecutionPhaseOutput) => void;
    } = {}
  ): KernelExecutor | undefined {
    if (this._kernelConnection) {
      const kernelExecutor = new KernelExecutor({
        connection: this._kernelConnection,
        model,
        onExecutionPhaseChanged,
      });
      kernelExecutor.execute(code, {
        iopubMessageHooks,
        shellMessageHooks,
        silent,
        stopOnError,
        storeHistory,
        allowStdin,
        suppressCodeExecutionErrors,
      });
      return kernelExecutor;
    }
  }

  /**
   * Interrupt the kernel
   */
  interrupt(): Promise<void> {
    if (!this._kernelConnection) {
      return Promise.resolve();
    }
    return this._kernelConnection.interrupt().catch(err => {
      console.error('[Kernel] Kernel interrupt failed:', err);
      throw err;
    });
  }

  /**
   * Restart the kernel
   */
  restart(): Promise<void> {
    if (!this._kernelConnection) {
      return Promise.resolve();
    }
    return this._kernelConnection.restart().catch(err => {
      console.error('[Kernel] Kernel restart failed:', err);
      throw err;
    });
  }

  /**
   * Shutdown the kernel
   */
  async shutdown(): Promise<void> {
    await this._session.kernel?.shutdown();
    this.connection?.dispose();
  }

  /**
   * Serialize the kernel to JSON
   */
  toJSON() {
    return {
      path: this._path,
      id: this.id,
      clientId: this.clientId,
      sessionId: this.sessionId,
      kernelInfo: this.info,
    };
  }

  /**
   * Serialize the kernel to string
   */
  toString() {
    return `id:${this.id} - client_id:${this.clientId} - session_id:${this.sessionId} - path:${this._path}`;
  }
}

export namespace Kernel {
  /**
   * Kernel options
   */
  export type IKernelProps = {
    /**
     * A path
     */
    path?: string;
    /**
     * Kernel manager
     */
    kernelManager: JupyterKernel.IManager;
    /**
     * Kernel specs manager
     */
    kernelspecsManager: KernelSpec.IManager;
    /**
     * Kernel name
     */
    kernelName: string;
    /**
     * Kernel spec name
     */
    kernelSpecName: string;
    /**
     * Kernel type
     */
    kernelType?: 'notebook' | 'file' | undefined;
    /**
     * Session manager
     */
    sessionManager: Session.IManager;
    /**
     * Kernel model
     */
    kernelModel?: JupyterKernel.IModel;
    /**
     * Which notebook semantics the kernel follows; `jupyter` by default.
     * A registered variant makes every cell on it reactive (see `jupyter/variant`).
     */
    variant?: JupyterVariant;
  };
}

export default Kernel;
