/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The kernel of one open notebook, on the backend the notebook belongs to.
 *
 * A notebook of the served directory runs in the browser (Pyodide); a notebook
 * of a space runs on the Jupyter server the host names. Each backend has a
 * service manager of its own, made on first use and kept for the page: the
 * browser's, and one per server address. They are never the page's shared
 * manager, so opening a notebook of one backend cannot hand its services to a
 * notebook of the other.
 *
 * Each notebook gets a session of its own, named and placed uniquely, so two
 * notebooks never share variables or imports; the kernel is shut down when the
 * notebook leaves the page.
 *
 * @module plugin/notebookKernel
 */

import { useEffect, useState } from 'react';
import { ServiceManager } from '@jupyterlab/services';
import { getBrowserServiceManager } from '../components/embed/useBrowserKernel';
import { DEFAULT_KERNEL_NAME } from '../jupyter/JupyterDefaults';
import { Kernel } from '../jupyter/kernel/Kernel';
import { createServerSettings, newUuid } from '../utils/Utils';

/** Where a notebook's kernel runs. */
export type NotebookBackend =
  | { kind: 'browser' }
  | { kind: 'server'; url: string; token: string; kernelName?: string };

export type NotebookKernel = {
  /** The service manager of the notebook's backend, once it is up. */
  serviceManager?: ServiceManager.IManager;
  /** The notebook's own kernel, once it is ready. */
  kernel?: Kernel;
  /** Why the kernel could not start, when it could not. */
  error?: string;
};

const serverServiceManagers = new Map<string, ServiceManager.IManager>();

/** The service manager of one Jupyter server, made on first use. */
export const getServerServiceManager = (
  url: string,
  token: string
): ServiceManager.IManager => {
  const key = `${url}\n${token}`;
  let manager = serverServiceManagers.get(key);
  if (!manager) {
    manager = new ServiceManager({
      serverSettings: createServerSettings(url, token),
    });
    serverServiceManagers.set(key, manager);
  }
  return manager;
};

/** The service manager of a backend: the browser's, or the named server's. */
export const serviceManagerOf = (
  backend: NotebookBackend
): Promise<ServiceManager.IManager> =>
  backend.kind === 'browser'
    ? getBrowserServiceManager()
    : Promise.resolve(getServerServiceManager(backend.url, backend.token));

/**
 * The session of one notebook: a name and a path no other session has, so
 * neither the browser's session manager (which reuses a session by name) nor
 * a Jupyter server (which reuses one by path) hands out another notebook's.
 */
export const newNotebookSession = (
  kernelSpecName: string
): { name: string; path: string } => {
  const id = newUuid();
  return { name: `${kernelSpecName}-${id}`, path: `notebook-${id}` };
};

/**
 * A kernel of the calling notebook's own on its backend. A change of backend
 * (another server, another kernel name, browser to server) shuts the kernel
 * down and starts one on the new backend.
 */
export const useNotebookKernel = (backend: NotebookBackend): NotebookKernel => {
  const [state, setState] = useState<NotebookKernel>({});
  const kind = backend.kind;
  const url = backend.kind === 'server' ? backend.url : '';
  const token = backend.kind === 'server' ? backend.token : '';
  const kernelName =
    (backend.kind === 'server' ? backend.kernelName : undefined) ??
    DEFAULT_KERNEL_NAME;
  useEffect(() => {
    let left = false;
    let started: Kernel | undefined;
    setState({});
    serviceManagerOf(kind === 'browser' ? { kind } : { kind, url, token })
      .then(async serviceManager => {
        await serviceManager.kernels.ready;
        if (left) {
          return;
        }
        const session = newNotebookSession(kernelName);
        const kernel = new Kernel({
          kernelName: session.name,
          kernelSpecName: kernelName,
          path: session.path,
          kernelManager: serviceManager.kernels,
          kernelspecsManager: serviceManager.kernelspecs,
          sessionManager: serviceManager.sessions,
        });
        started = kernel;
        await kernel.ready;
        if (left) {
          void kernel.shutdown().catch(() => undefined);
          return;
        }
        setState({ serviceManager, kernel });
      })
      .catch((reason: unknown) => {
        if (!left) {
          setState({
            error: reason instanceof Error ? reason.message : String(reason),
          });
        }
      });
    return () => {
      left = true;
      void started?.shutdown().catch(() => undefined);
    };
  }, [kind, url, token, kernelName]);
  return state;
};
