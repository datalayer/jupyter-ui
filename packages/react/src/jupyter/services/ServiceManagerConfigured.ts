/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Which service manager a configuration gets.
 *
 * Code runs on Pyodide (`lite`), on a Jupyter server somebody names, or on a
 * Datalayer cloud runtime whose manager the host passes in. There is no hosted
 * server to fall back on: a configuration that names none gets the manager
 * that asks no server, so nothing is called and a component that needs a
 * kernel shows that it has none.
 */

import { ServerConnection, ServiceManager } from '@jupyterlab/services';
import { ServiceManagerLess } from './ServiceManagerLess';

/**
 * The connection settings of a named Jupyter server.
 */
export const createServerSettings = (
  jupyterServerUrl: string,
  jupyterServerToken: string
) => {
  return ServerConnection.makeSettings({
    baseUrl: jupyterServerUrl,
    wsUrl: jupyterServerUrl.replace(/^http/, 'ws'),
    token: jupyterServerToken,
    appendToken: true,
    init: {
      mode: 'cors',
      credentials: 'include',
      cache: 'no-store',
    },
  });
};

let unconfigured: ServiceManagerLess | undefined;

/**
 * The manager of a page where no Jupyter server is named: one for the page,
 * so that it can be told apart from a manager somebody chose.
 */
export const getUnconfiguredServiceManager = (): ServiceManagerLess => {
  if (!unconfigured) {
    unconfigured = new ServiceManagerLess();
  }
  return unconfigured;
};

/**
 * Whether a manager is the one standing for "no Jupyter server is named".
 */
export const isUnconfiguredServiceManager = (
  serviceManager?: ServiceManager.IManager
): boolean => serviceManager !== undefined && serviceManager === unconfigured;

/**
 * The manager for a named Jupyter server, or the one that asks no server when
 * the URL is empty.
 */
export const createConfiguredServiceManager = (
  jupyterServerUrl: string,
  jupyterServerToken: string
): ServiceManager.IManager => {
  if (!jupyterServerUrl) {
    return getUnconfiguredServiceManager();
  }
  return new ServiceManager({
    serverSettings: createServerSettings(jupyterServerUrl, jupyterServerToken),
  });
};
