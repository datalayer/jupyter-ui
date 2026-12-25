/**
 * @jest-environment jsdom
 */

/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * `loadJupyterConfig` takes the server from the caller, else from the page.
 * There is no other: with neither, the URL is empty and `PageConfig` is not
 * pointed anywhere.
 */

import { describe, it, expect, beforeEach } from '@jest/globals';
import { PageConfig } from '@jupyterlab/coreutils';
import {
  ensureJupyterConfig,
  getJupyterServerToken,
  getJupyterServerUrl,
  loadJupyterConfig,
  resetJupyterConfig,
} from '../JupyterConfig';

const setPageConfig = (content?: string) => {
  document.getElementById('jupyter-config-data')?.remove();
  if (content !== undefined) {
    const script = document.createElement('script');
    script.id = 'jupyter-config-data';
    script.type = 'application/json';
    script.textContent = content;
    document.head.appendChild(script);
  }
};

describe('loadJupyterConfig', () => {
  beforeEach(() => {
    resetJupyterConfig();
    setPageConfig();
    PageConfig.setOption('baseUrl', '');
    PageConfig.setOption('wsUrl', '');
    PageConfig.setOption('token', '');
  });

  it('names no server when nothing is configured', () => {
    const config = loadJupyterConfig({});
    expect(config.jupyterServerUrl).toBe('');
    expect(config.jupyterServerToken).toBe('');
    expect(getJupyterServerUrl()).toBe('');
    expect(PageConfig.getOption('baseUrl')).toBe('');
    expect(PageConfig.getOption('wsUrl')).toBe('');
  });

  it('names no server on a page whose configuration is empty', () => {
    setPageConfig('');
    expect(loadJupyterConfig({}).jupyterServerUrl).toBe('');
  });

  it('takes the server the caller names', () => {
    const config = loadJupyterConfig({
      jupyterServerUrl: 'http://localhost:8686/api/jupyter-server',
      jupyterServerToken: 'a-token',
    });
    expect(config.jupyterServerUrl).toBe(
      'http://localhost:8686/api/jupyter-server'
    );
    expect(getJupyterServerToken()).toBe('a-token');
    expect(PageConfig.getOption('baseUrl')).toBe(
      'http://localhost:8686/api/jupyter-server'
    );
    expect(PageConfig.getOption('wsUrl')).toBe(
      'ws://localhost:8686/api/jupyter-server'
    );
  });

  it('gives a named server no token of its own', () => {
    loadJupyterConfig({ jupyterServerUrl: 'http://localhost:8686' });
    expect(getJupyterServerToken()).toBe('');
  });

  it('takes the server the page names', () => {
    setPageConfig(
      JSON.stringify({ baseUrl: 'http://localhost:8686/page', token: 'page' })
    );
    const config = loadJupyterConfig({});
    expect(config.jupyterServerUrl).toBe('http://localhost:8686/page');
    expect(config.jupyterServerToken).toBe('page');
  });

  it('prefers the caller to the page', () => {
    setPageConfig(JSON.stringify({ baseUrl: 'http://localhost:8686/page' }));
    expect(
      loadJupyterConfig({ jupyterServerUrl: 'http://localhost:9999' })
        .jupyterServerUrl
    ).toBe('http://localhost:9999');
  });

  it('points a lite page at its own origin', () => {
    expect(loadJupyterConfig({ lite: true }).jupyterServerUrl).toBe(
      location.protocol + '//' + location.host
    );
  });
});

describe('ensureJupyterConfig with nothing configured', () => {
  it('names no server', () => {
    resetJupyterConfig();
    PageConfig.setOption('baseUrl', '');
    PageConfig.setOption('token', '');
    const config = ensureJupyterConfig();
    expect(config.jupyterServerUrl).toBe('');
    expect(config.jupyterServerToken).toBe('');
  });
});
