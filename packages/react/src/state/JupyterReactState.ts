/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { useEffect, useState, useMemo } from 'react';
import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import {
  ServiceManager,
  Kernel as JupyterKernel,
  Session,
} from '@jupyterlab/services';
import { setupPrimerPortals } from '@datalayer/primer-addons';
import {
  getJupyterServerUrl,
  createLiteServiceManager,
  DEFAULT_KERNEL_NAME,
} from '../jupyter';
import {
  ServiceManagerLess,
  createConfiguredServiceManager,
  getUnconfiguredServiceManager,
  isUnconfiguredServiceManager,
} from '../jupyter/services';
import { JupyterLabAppAdapter } from '../components/jupyterlab';
import { Kernel } from '../jupyter/kernel/Kernel';
import { IJupyterConfig, loadJupyterConfig } from '../jupyter/JupyterConfig';
import { cellsStore, CellsState } from '../components/cell/CellState';
import { consoleStore, ConsoleState } from '../components/console/ConsoleState';
import {
  notebookStore,
  NotebookState,
} from '../components/notebook/NotebookState';
import { outputsStore, OutputState } from '../components/output/OutputState';
import {
  terminalStore,
  TerminalState,
} from '../components/terminal/TerminalState';
import { IJupyterProps } from '../jupyter';
import { Colormode } from '../theme';
import { createServerSettings, ensureJupyterAuth } from '../utils';

export type OnSessionConnection = (
  kernelConnection: Session.ISessionConnection | undefined
) => void;

export type KernelTransfer = {
  transfer: (to: JupyterKernel.IKernelConnection) => void;
};

export type JupyterReactState = {
  cellsStore: CellsState;
  consoleStore: ConsoleState;
  jupyterConfig?: IJupyterConfig;
  kernel?: Kernel;
  kernelIsLoading: boolean;
  notebookStore: NotebookState;
  outputStore: OutputState;
  serviceManager?: ServiceManager.IManager;
  terminalStore: TerminalState;
  version: string;
  colormode: Colormode;
  /**
   * Optional background color override.
   * When set (e.g. by JupyterReactTheme), notebook extensions such as
   * cell sidebars can read this value and render with the same background.
   */
  backgroundColor?: string;
  /**
   * JupyterLabApp adapter.
   */
  jupyterLabAdapter?: JupyterLabAppAdapter;
  /**
   * Set the JupyterLabAdapter.
   */
  setJupyterLabAdapter: (jupyterLabAdapter: JupyterLabAppAdapter) => void;
  setJupyterConfig: (configuration?: IJupyterConfig) => void;
  /**
   * Set the Kernel, letting everything observing the store know.
   */
  setKernel: (kernel?: Kernel) => void;
  /**
   * Say whether a Kernel is being looked up or started.
   */
  setKernelIsLoading: (kernelIsLoading: boolean) => void;
  setServiceManager: (serviceManager?: ServiceManager.IManager) => void;
  setVersion: (version: string) => void;
  setColormode: (colormode: Colormode) => void;
  setBackgroundColor: (backgroundColor?: string) => void;
};

// Module-level default configuration
// This ensures the store is NEVER undefined, preventing crashes when child components
// access it during initial render. Updates to match props happen after render completes.
const DEFAULT_CONFIG: IJupyterConfig = loadJupyterConfig({
  collaborative: false,
  lite: false,
  jupyterServerUrl: undefined,
  jupyterServerToken: undefined,
  terminals: false,
});

export const jupyterReactStore = createStore<JupyterReactState>((set, get) => ({
  version: '',
  jupyterLabAdapter: undefined,
  jupyterConfig: DEFAULT_CONFIG,
  kernelIsLoading: true,
  kernel: undefined,
  serviceManager: undefined,
  cellsStore: cellsStore.getState(),
  consoleStore: consoleStore.getState(),
  notebookStore: notebookStore.getState(),
  outputStore: outputsStore.getState(),
  terminalStore: terminalStore.getState(),
  colormode: 'light',
  backgroundColor: undefined,
  setJupyterLabAdapter: (jupyterLabAdapter: JupyterLabAppAdapter) => {
    set(_state => ({ jupyterLabAdapter }));
  },
  setJupyterConfig: (jupyterConfig?: IJupyterConfig) => {
    set(_state => ({ jupyterConfig }));
  },
  setKernel: (kernel?: Kernel) => {
    set(_state => ({ kernel }));
  },
  setKernelIsLoading: (kernelIsLoading: boolean) => {
    set(_state => ({ kernelIsLoading }));
  },
  setServiceManager: (serviceManager?: ServiceManager.IManager) => {
    set(_state => ({ serviceManager }));
  },
  setVersion: version => {
    if (version && !get().version) {
      set(_state => ({ version }));
    }
  },
  setColormode: colormode => {
    // Resolve 'auto' to the actual OS preference before calling
    // setupPrimerPortals, which sets DOM data-attributes for Primer.
    const resolved =
      colormode === 'auto'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : colormode;

    // Avoid triggering a store update when the effective mode is unchanged.
    // Multiple theme boundaries can call this setter during mount.
    if (get().colormode === resolved) {
      setupPrimerPortals(resolved);
      return;
    }

    setupPrimerPortals(resolved);
    set(_state => ({ colormode: resolved }));
  },
  setBackgroundColor: (backgroundColor?: string) => {
    set(_state => ({ backgroundColor }));
  },
}));

// Module-level flag to ensure config is only initialized once
// This prevents render-during-render warnings when multiple components
// call useJupyterReactStoreFromProps simultaneously
let configInitializationScheduled = false;

// TODO Reuse code portions from JupyterContext.
export function useJupyterReactStore(): JupyterReactState;

export function useJupyterReactStore<T>(
  selector: (state: JupyterReactState) => T
): T;
export function useJupyterReactStore<T>(
  selector?: (state: JupyterReactState) => T
) {
  return useStore(jupyterReactStore, selector!);
}

export function useJupyterReactStoreFromProps(
  props: IJupyterProps
): JupyterReactState;
export function useJupyterReactStoreFromProps(
  props: IJupyterProps
): JupyterReactState {
  const {
    defaultKernelName = DEFAULT_KERNEL_NAME,
    initCode = '',
    jupyterServerToken = props.serviceManager?.serverSettings.token,
    jupyterServerUrl = props.serviceManager?.serverSettings.baseUrl,
    lite = false,
    serverless,
    serviceManager: propsServiceManager,
    startDefaultKernel = false,
    terminals = false,
    useRunningKernelId = props.useRunningKernelId,
    useRunningKernelIndex = props.useRunningKernelIndex || -1,
  } = props;

  const jupyterConfig = useMemo<IJupyterConfig>(() => {
    // Store always has DEFAULT_CONFIG, so we can safely access it
    const storeConfig = jupyterReactStore.getState().jupyterConfig!;

    // Create config from props
    const config = loadJupyterConfig({
      collaborative: false,
      lite,
      jupyterServerUrl,
      jupyterServerToken,
      terminals,
    });

    // Check if config needs updating (compare actual IJupyterConfig fields)
    const needsUpdate =
      storeConfig.jupyterServerUrl !== config.jupyterServerUrl ||
      storeConfig.jupyterServerToken !== config.jupyterServerToken;

    // Defer update to after render completes (prevents render-during-render warning)
    // A component that names no server keeps the configuration another one
    // published: it has nothing to say about where the code runs.
    if (
      needsUpdate &&
      config.jupyterServerUrl &&
      !configInitializationScheduled
    ) {
      configInitializationScheduled = true;
      queueMicrotask(() => {
        jupyterReactStore.getState().setJupyterConfig(config);
        configInitializationScheduled = false; // Reset flag for future updates
      });
    }

    // Return the config from props (components use this immediately)
    return config;
  }, [lite, jupyterServerUrl, jupyterServerToken, terminals]);

  // Seeded from the props, then from the store: a component reached without a
  // manager of its own should use the one the application already published —
  // a JupyterLite sandbox running in this page, say — rather than build a
  // second one from the configured server URL and poll a host nobody asked
  // for. The store is what "the fallback" means; building was skipping it.
  //
  // Code runs on Pyodide (`lite`), on a Jupyter server the props or the page
  // name, or on a manager the host passes in (a cloud runtime). A component
  // given none of those is not configured: it builds no network manager.
  const configured = Boolean(lite) || Boolean(jupyterConfig.jupyterServerUrl);
  // The manager the application published, as this component may use it: the
  // one standing for "no server is named" is nothing to a component that
  // does name one.
  const publishedServiceManager = (): ServiceManager.IManager | undefined => {
    const published = jupyterReactStore.getState().serviceManager;
    return configured && isUnconfiguredServiceManager(published)
      ? undefined
      : published;
  };
  const [serviceManager, setServiceManager] = useState<
    ServiceManager.IManager | undefined
  >(propsServiceManager ?? publishedServiceManager());
  const [_, setKernel] = useState<Kernel>();
  const [__, setIsLoading] = useState<boolean>(
    startDefaultKernel ||
      useRunningKernelIndex > -1 ||
      Boolean(useRunningKernelId)
  );

  useEffect(() => {
    if (propsServiceManager) {
      setKernel(undefined);
      jupyterReactStore.getState().setKernel(undefined);
      const shouldLoad =
        startDefaultKernel ||
        useRunningKernelIndex > -1 ||
        Boolean(useRunningKernelId);
      setIsLoading(shouldLoad);
      jupyterReactStore.getState().setKernelIsLoading(shouldLoad);
      setServiceManager(propsServiceManager);
      jupyterReactStore.getState().setServiceManager(propsServiceManager);
    }
  }, [
    propsServiceManager,
    startDefaultKernel,
    useRunningKernelId,
    useRunningKernelIndex,
  ]);

  // Setup a Service Manager if needed.
  useEffect(() => {
    if (serverless) {
      const serviceManager = new ServiceManagerLess();
      setServiceManager(serviceManager);
      jupyterReactStore.getState().setServiceManager(serviceManager);
      return;
    }
    if (!serviceManager || isUnconfiguredServiceManager(serviceManager)) {
      // Published by something else in the application while this component
      // was mounting — adopt it rather than racing it with a second manager.
      const published = publishedServiceManager();
      if (published) {
        setServiceManager(published);
        return;
      }
      if (!configured) {
        /*
         * No service manager, no server URL (prop or page) and no `lite`:
         * nothing is called. The manager that asks no server is published so
         * that components render, and one that needs a kernel shows it has
         * none.
         */
        const none = getUnconfiguredServiceManager();
        jupyterReactStore.getState().setServiceManager(none);
        setServiceManager(none);
        if (
          startDefaultKernel ||
          useRunningKernelIndex > -1 ||
          Boolean(useRunningKernelId)
        ) {
          console.error(
            'A kernel is asked and nothing can run it: give `lite`, a `jupyterServerUrl` (prop or page configuration) or a `serviceManager`.'
          );
          setIsLoading(false);
          jupyterReactStore.getState().setKernelIsLoading(false);
        }
        return;
      }
      /*
       * Another component may publish a manager while this effect waits (the
       * auth check and the lite start are both asynchronous). Then that one
       * is adopted, so the application ends up with a single manager.
       */
      const adoptPublished = (): boolean => {
        const already = publishedServiceManager();
        if (already) {
          setServiceManager(already);
          return true;
        }
        return false;
      };
      // A manager already made is not disposed when another won: disposing
      // rejects its polls ("Poll ... is disposed"), and nothing awaits them.
      const commit = (created: ServiceManager.IManager) => {
        if (adoptPublished()) {
          return;
        }
        jupyterReactStore.getState().setServiceManager(created);
        setServiceManager(created);
      };
      if (lite) {
        createLiteServiceManager(lite).then(commit);
        return;
      }
      const serverSettings = createServerSettings(
        jupyterConfig.jupyterServerUrl,
        jupyterConfig.jupyterServerToken
      );
      ensureJupyterAuth(serverSettings).then(isAuth => {
        if (!isAuth) {
          const loginUrl =
            getJupyterServerUrl() + '/login?next=' + window.location;
          console.warn(
            'You need to authenticate on the Jupyter Server URL',
            loginUrl
          );
          //          window.location.replace(loginUrl);
        }
        if (useRunningKernelId && useRunningKernelIndex > -1) {
          throw new Error(
            'You can not ask for useRunningKernelId and useRunningKernelIndex at the same time.'
          );
        }
        if (
          startDefaultKernel &&
          (useRunningKernelId || useRunningKernelIndex > -1)
        ) {
          throw new Error(
            'You can not ask for startDefaultKernel and (useRunningKernelId or useRunningKernelIndex) at the same time.'
          );
        }
        // Checked before one is made, so none is made for nothing.
        if (adoptPublished()) {
          return;
        }
        commit(
          createConfiguredServiceManager(
            jupyterConfig.jupyterServerUrl,
            jupyterConfig.jupyterServerToken
          )
        );
      });
    }
  }, [lite, serverless, jupyterServerUrl, configured]);

  // A component that names nothing follows the application: when another
  // component publishes a manager, this one uses it.
  useEffect(() => {
    if (configured || serverless || propsServiceManager) {
      return;
    }
    return jupyterReactStore.subscribe(state => {
      if (state.serviceManager) {
        setServiceManager(state.serviceManager);
      }
    });
  }, [configured, serverless, propsServiceManager]);

  // Setup a Kernel if needed.
  useEffect(() => {
    // No server is named: there is no kernel to look up or start.
    if (isUnconfiguredServiceManager(serviceManager)) {
      return;
    }
    serviceManager?.kernels.ready.then(async () => {
      const waitForRunningKernelByMatcher = async (
        matcher: (model: JupyterKernel.IModel) => boolean
      ): Promise<JupyterKernel.IModel | undefined> => {
        const maxAttempts = 20;
        const retryDelayMs = 500;
        for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
          await serviceManager.kernels.refreshRunning();
          const runnings = Array.from(serviceManager.kernels.running());
          const model = runnings.find(matcher);
          if (model) {
            return model;
          }
          if (attempt < maxAttempts - 1) {
            await new Promise<void>(resolve => {
              window.setTimeout(resolve, retryDelayMs);
            });
          }
        }
        return undefined;
      };

      const waitForRunningKernelByIndex = async (
        index: number
      ): Promise<JupyterKernel.IModel | undefined> => {
        const maxAttempts = 20;
        const retryDelayMs = 500;
        for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
          await serviceManager.kernels.refreshRunning();
          const runnings = Array.from(serviceManager.kernels.running());
          const model = runnings[index];
          if (model) {
            return model;
          }
          if (attempt < maxAttempts - 1) {
            await new Promise<void>(resolve => {
              window.setTimeout(resolve, retryDelayMs);
            });
          }
        }
        return undefined;
      };

      if (useRunningKernelIndex > -1) {
        const model = await waitForRunningKernelByIndex(useRunningKernelIndex);
        if (!model) {
          console.warn(
            `No running kernel found at index ${useRunningKernelIndex}.`
          );
          setKernel(undefined);
          jupyterReactStore.getState().setKernel(undefined);
          setIsLoading(false);
          jupyterReactStore.getState().setKernelIsLoading(false);
          return;
        }
        const existingKernel = new Kernel({
          kernelManager: serviceManager.kernels,
          kernelName: model.name,
          kernelSpecName: model.name,
          kernelModel: model,
          kernelspecsManager: serviceManager.kernelspecs,
          sessionManager: serviceManager.sessions,
        });
        if (initCode) {
          try {
            await existingKernel.execute(initCode)?.done;
          } catch (error) {
            console.error('Failed to execute the initial code', error);
          }
        }
        setKernel(existingKernel);
        jupyterReactStore.getState().setKernel(existingKernel);
        setIsLoading(false);
        jupyterReactStore.getState().setKernelIsLoading(false);
      } else if (useRunningKernelId) {
        const model = await waitForRunningKernelByMatcher(
          running => running.id === useRunningKernelId
        );
        if (model) {
          const existingKernel = new Kernel({
            kernelManager: serviceManager.kernels,
            kernelName: model.name,
            kernelSpecName: model.name,
            kernelModel: model,
            kernelspecsManager: serviceManager.kernelspecs,
            sessionManager: serviceManager.sessions,
          });
          if (initCode) {
            try {
              await existingKernel.execute(initCode)?.done;
            } catch (error) {
              console.error('Failed to execute the initial code', error);
            }
          }
          setKernel(existingKernel);
          jupyterReactStore.getState().setKernel(existingKernel);
          setIsLoading(false);
          jupyterReactStore.getState().setKernelIsLoading(false);
        } else {
          console.warn(
            `No running kernel found with id "${useRunningKernelId}".`
          );
          setKernel(undefined);
          jupyterReactStore.getState().setKernel(undefined);
          setIsLoading(false);
          jupyterReactStore.getState().setKernelIsLoading(false);
        }
      } else if (startDefaultKernel) {
        const defaultKernel = new Kernel({
          kernelName: defaultKernelName,
          kernelSpecName: defaultKernelName,
          kernelManager: serviceManager.kernels,
          kernelspecsManager: serviceManager.kernelspecs,
          sessionManager: serviceManager.sessions,
        });
        defaultKernel.ready.then(async () => {
          if (initCode) {
            try {
              await defaultKernel.execute(initCode)?.done;
            } catch (error) {
              console.error('Failed to execute the initial code', error);
            }
          }
          setKernel(defaultKernel);
          jupyterReactStore.getState().setKernel(defaultKernel);
          setIsLoading(false);
          jupyterReactStore.getState().setKernelIsLoading(false);
        });
      }
    });
  }, [serviceManager, useRunningKernelId, useRunningKernelIndex]);

  return useStore(jupyterReactStore);
}

export default useJupyterReactStore;
