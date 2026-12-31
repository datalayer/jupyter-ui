/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/*
 * No Jupyter server is named here. Code runs on Pyodide (`lite`), on a Jupyter
 * server the page or the caller names, or on a Datalayer cloud runtime. With
 * none of those, no network service manager is built.
 */

/**
 * The Jupyter server that was hosted on core1. It is disabled: nothing
 * connects to it. The URL is kept only to show that entry, disabled, where a
 * page lists the places code can run.
 */
export const DISABLED_CORE1_JUPYTER_SERVER_URL =
  'https://core1.datalayer.run/api/jupyter-server';

/**
 * The URL prefix for the kernel api.
 */
export const DEFAULT_API_KERNEL_PREFIX_URL = '/api/jupyter-server';

export const DEFAULT_KERNEL_NAME = 'python';
