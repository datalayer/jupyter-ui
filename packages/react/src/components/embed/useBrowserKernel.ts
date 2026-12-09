/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The kernel an embed runs on: Python in the browser (Pyodide), whatever the
 * host page is connected to.
 *
 * An embed never reads the application's Jupyter store: a host signed in to a
 * Jupyter server has published that server's manager there, and an embed
 * adopting it would wait for a kernel of a server it was never meant to use.
 * The browser's service manager is made once for the page and shared by its
 * embeds; each embed starts a kernel of its own on it and shuts it down when
 * it leaves the page.
 *
 * @module components/embed/useBrowserKernel
 */

import { useEffect, useState } from 'react';
import type { ServiceManager } from '@jupyterlab/services';
import { DEFAULT_KERNEL_NAME } from '../../jupyter/JupyterDefaults';
import { Kernel } from '../../jupyter/kernel/Kernel';
import { createLiteServiceManager } from '../../jupyter/services/ServiceManagerLite';

let browserServiceManager: Promise<ServiceManager.IManager> | undefined;

/** The page's browser service manager, made on first use. */
export const getBrowserServiceManager =
  (): Promise<ServiceManager.IManager> => {
    if (!browserServiceManager) {
      browserServiceManager = createLiteServiceManager(true);
      // A start that failed is tried again by the next embed.
      browserServiceManager.catch(() => {
        browserServiceManager = undefined;
      });
    }
    return browserServiceManager;
  };

export type BrowserKernel = {
  /** The browser's service manager, once it is up. */
  serviceManager?: ServiceManager.IManager;
  /** A kernel of this embed's own, once it is ready. */
  kernel?: Kernel;
  /** Why Python could not start, when it could not. */
  error?: string;
};

/** A Python kernel in the browser, of the calling component's own. */
export const useBrowserKernel = (): BrowserKernel => {
  const [state, setState] = useState<BrowserKernel>({});
  useEffect(() => {
    let left = false;
    let started: Kernel | undefined;
    const fail = (reason: unknown) => {
      if (!left) {
        setState({
          error: reason instanceof Error ? reason.message : String(reason),
        });
      }
    };
    getBrowserServiceManager()
      .then(async serviceManager => {
        await serviceManager.kernels.ready;
        if (left) {
          return;
        }
        const kernel = new Kernel({
          kernelName: DEFAULT_KERNEL_NAME,
          kernelSpecName: DEFAULT_KERNEL_NAME,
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
      .catch(fail);
    return () => {
      left = true;
      void started?.shutdown().catch(() => undefined);
    };
  }, []);
  return state;
};

export default useBrowserKernel;
