/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The kernel of a notebook: a session no other notebook has, and a service
 * manager per backend (the browser's is not a server's, one server's is not
 * another's).
 */

import { describe, expect, it, jest } from '@jest/globals';

const made: Array<{ baseUrl: string; token: string }> = [];

jest.mock('@jupyterlab/services', () => ({
  ServiceManager: class {
    serverSettings: { baseUrl: string; token: string };
    constructor(options: {
      serverSettings: { baseUrl: string; token: string };
    }) {
      this.serverSettings = options.serverSettings;
      made.push(options.serverSettings);
    }
  },
}));
jest.mock('../../utils/Utils', () => {
  let n = 0;
  return {
    createServerSettings: (baseUrl: string, token: string) => ({
      baseUrl,
      token,
    }),
    newUuid: () => `uuid-${++n}`,
  };
});
const browserManager = { name: 'browser' };
jest.mock('../../components/embed/useBrowserKernel', () => ({
  getBrowserServiceManager: () => Promise.resolve(browserManager),
}));
jest.mock('../../jupyter/kernel/Kernel', () => ({ Kernel: class {} }));
jest.mock('../../jupyter/JupyterDefaults', () => ({
  DEFAULT_KERNEL_NAME: 'python',
}));

import {
  getServerServiceManager,
  newNotebookSession,
  serviceManagerOf,
} from '../notebookKernel';

describe('the session of a notebook', () => {
  it('has a name and a path no other session has', () => {
    const first = newNotebookSession('python');
    const second = newNotebookSession('python');
    expect(first.name).not.toBe(second.name);
    expect(first.path).not.toBe(second.path);
    // Not the kernelspec's name, which every notebook of that kernel shares.
    expect(first.name).not.toBe('python');
    expect(first.name.startsWith('python-')).toBe(true);
  });
});

describe('the service manager of a backend', () => {
  it('is one per server address, made once', () => {
    const a = getServerServiceManager('http://a:8888', 't');
    expect(getServerServiceManager('http://a:8888', 't')).toBe(a);
    const b = getServerServiceManager('http://b:8888', 't');
    expect(b).not.toBe(a);
    expect(getServerServiceManager('http://a:8888', 'other')).not.toBe(a);
    expect(made.map(settings => settings.baseUrl)).toEqual([
      'http://a:8888',
      'http://b:8888',
      'http://a:8888',
    ]);
  });

  it("is the browser's for a notebook of the directory, whatever opened before", async () => {
    const server = await serviceManagerOf({
      kind: 'server',
      url: 'http://a:8888',
      token: 't',
    });
    const browser = await serviceManagerOf({ kind: 'browser' });
    expect(browser).toBe(browserManager);
    expect(browser).not.toBe(server);
    // And the server's again after the browser's.
    expect(
      await serviceManagerOf({
        kind: 'server',
        url: 'http://a:8888',
        token: 't',
      })
    ).toBe(server);
  });
});
