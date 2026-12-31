/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * There is no hosted Jupyter server to fall back on: a configuration that
 * names no server gets the manager that asks none, and a named server still
 * gets a real one.
 */

import {
  describe,
  it,
  expect,
  jest,
  beforeEach,
  afterEach,
} from '@jest/globals';
import { ServerConnection, ServiceManager } from '@jupyterlab/services';

// The real manager starts polling its server when it is made, and rejects
// those polls when disposed: here it only keeps the settings it was given.
jest.mock('@jupyterlab/services', () => {
  const actual = jest.requireActual<typeof import('@jupyterlab/services')>(
    '@jupyterlab/services'
  );
  class NetworkServiceManager {
    serverSettings: unknown;
    constructor(options: { serverSettings: unknown }) {
      this.serverSettings = options.serverSettings;
    }
  }
  return { ...actual, ServiceManager: NetworkServiceManager };
});
import { ServiceManagerLess } from '../services/ServiceManagerLess';
import {
  createConfiguredServiceManager,
  getUnconfiguredServiceManager,
  isUnconfiguredServiceManager,
} from '../services/ServiceManagerConfigured';
import * as defaults from '../JupyterDefaults';

describe('the service manager of a configuration', () => {
  let request: jest.SpiedFunction<typeof ServerConnection.makeRequest>;
  beforeEach(() => {
    request = jest
      .spyOn(ServerConnection, 'makeRequest')
      .mockRejectedValue(new Error('no server answers in a test'));
  });
  afterEach(() => {
    request.mockRestore();
  });

  it('builds no network manager when nothing is configured', async () => {
    const manager = createConfiguredServiceManager('', '');
    expect(manager).toBeInstanceOf(ServiceManagerLess);
    expect(manager).not.toBeInstanceOf(ServiceManager);
    expect(isUnconfiguredServiceManager(manager)).toBe(true);
    await manager.ready;
    await manager.kernels.ready;
    await manager.sessions.ready;
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(request).not.toHaveBeenCalled();
  });

  it('gives one such manager for the page', () => {
    expect(createConfiguredServiceManager('', '')).toBe(
      getUnconfiguredServiceManager()
    );
  });

  it('still builds a network manager for a configured URL', () => {
    const manager = createConfiguredServiceManager(
      'http://localhost:8686/api/jupyter-server',
      'a-token'
    );
    expect(manager).toBeInstanceOf(ServiceManager);
    expect(manager).not.toBeInstanceOf(ServiceManagerLess);
    expect(isUnconfiguredServiceManager(manager)).toBe(false);
    expect(manager.serverSettings.baseUrl).toBe(
      'http://localhost:8686/api/jupyter-server'
    );
    expect(manager.serverSettings.wsUrl).toBe(
      'ws://localhost:8686/api/jupyter-server'
    );
    expect(manager.serverSettings.token).toBe('a-token');
  });

  it('tells a chosen serverless manager from the unconfigured one', () => {
    expect(isUnconfiguredServiceManager(new ServiceManagerLess())).toBe(false);
    expect(isUnconfiguredServiceManager(undefined)).toBe(false);
  });

  it('names no default server, only the disabled core1 one', () => {
    expect(Object.keys(defaults).sort()).toEqual([
      'DEFAULT_API_KERNEL_PREFIX_URL',
      'DEFAULT_KERNEL_NAME',
      'DISABLED_CORE1_JUPYTER_SERVER_URL',
    ]);
  });
});
