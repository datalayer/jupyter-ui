/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The interface of `jupyter-react server`, built into the Python wheel.
 *
 * The output lands under `share/datalayer/reactor/apps/jupyter-react`, which
 * is what the command serves and what `hatch` packages.
 * `__JUPYTER_REACT_BACKEND_URL__` is empty: the page and the API share an
 * origin. In development the API is proxied to the command's default port,
 * where `jupyter-react server --no-open` runs beside `npm run dev`.
 *
 * The rest is what Datalayer Decks' interface needs for the same stack
 * (Reactor, Primer, JupyterLab, agent-runtimes), and is explained there.
 */

import { defineConfig, rspack } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginStyledComponents } from '@rsbuild/plugin-styled-components';
import fs from 'node:fs';
import path from 'node:path';

/**
 * A file of an installed package, from the nearest `node_modules` above this
 * app that holds the page's dependencies (the one with `react`): a plain
 * checkout installs one here, the Datalayer workspace hoists everything to
 * its root. The repository's own root `node_modules` carries only its tools
 * (an older styled-components among them), and is passed over.
 */
const installed = (file: string, from = import.meta.dirname): string => {
  for (let directory = from; ; directory = path.dirname(directory)) {
    const modules = path.join(directory, 'node_modules');
    const candidate = path.join(modules, file);
    if (
      fs.existsSync(path.join(modules, 'react', 'package.json')) &&
      fs.existsSync(candidate)
    ) {
      return candidate;
    }
    if (directory === path.dirname(directory)) {
      throw new Error(`${file} is not installed: run npm install in ${from}`);
    }
  }
};

/** A sibling checkout of the Datalayer workspace, when this is one. */
const checkout = (relative: string): string | undefined => {
  const directory = path.resolve(import.meta.dirname, relative);
  return fs.existsSync(directory) ? directory : undefined;
};

const primerAddons = checkout('../../../../../primer/addons');
const reactor = checkout('../../../../../datalayer/reactor/src');

/** Where `jupyter-react server --no-open` runs beside `npm run dev`. */
const DEV_HOST = process.env.JUPYTER_REACT_DEV_HOST ?? 'http://127.0.0.1:8796';

export default defineConfig({
  plugins: [
    pluginReact(),
    pluginStyledComponents({ displayName: true, fileName: false }),
  ],
  source: {
    entry: { index: './src/main.tsx' },
    define: {
      // Empty: the page and the API share an origin, in the wheel and in
      // development alike (the development server proxies the API, below).
      __JUPYTER_REACT_BACKEND_URL__: JSON.stringify(
        process.env.JUPYTER_REACT_BACKEND_URL ?? ''
      ),
      __JUPYTER_REACT_AI_INFERENCE_URL__: JSON.stringify(
        process.env.DATALAYER_AI_INFERENCE_URL ?? ''
      ),
    },
  },
  html: { title: 'Jupyter React' },
  tools: {
    // JupyterLab's dependencies read `process.env` in the browser.
    rspack: {
      plugins: [
        new rspack.ProvidePlugin({ process: installed('process/browser.js') }),
      ],
    },
    // `scrollbar.raw.css` is imported for its text; piplite's wheels are assets.
    bundlerChain(chain, { CHAIN_ID }) {
      chain.module.rule(CHAIN_ID.RULE.CSS).exclude.add(/\.raw\.css$/);
      chain.module
        .rule('raw-css')
        .test(/\.raw\.css$/)
        .type('asset/source');
      chain.module
        .rule('wheel')
        .test(/\.whl$/)
        .type('asset/resource');
    },
  },
  resolve: {
    dedupe: ['styled-components'],
    alias: {
      // One React, one Primer, one styled-components for the whole page.
      react$: installed('react/index.js'),
      'react/jsx-runtime$': installed('react/jsx-runtime.js'),
      'react/jsx-dev-runtime$': installed('react/jsx-dev-runtime.js'),
      'react-dom$': installed('react-dom/index.js'),
      'react-dom/client$': installed('react-dom/client.js'),
      '@primer/react$': installed('@primer/react/lib/index.js'),
      '@primer/react/experimental$': installed(
        '@primer/react/lib/experimental/index.js'
      ),
      'styled-components$': installed(
        'styled-components/dist/styled-components.browser.esm.js'
      ),
      // The workspace's checkouts, when there is one: what the other
      // packages of the page are built against.
      ...(primerAddons ? { '@datalayer/primer-addons': primerAddons } : {}),
      ...(reactor
        ? {
            '@datalayer/reactor/react$': path.join(reactor, 'react/index.ts'),
            '@datalayer/reactor/tools$': path.join(reactor, 'tools/index.ts'),
            '@datalayer/reactor$': path.join(reactor, 'index.ts'),
          }
        : {}),
      stream$: installed('stream-browserify/index.js'),
      assert$: installed('assert/build/assert.js'),
      'react-router-dom$': installed('react-router-dom/dist/index.js'),
      // `@datalayer/core` requires Next's navigation inside a try: not a Next page.
      'next/navigation': false,
      'next/router': false,
    },
  },
  server: {
    port: 5196,
    // The host answers its own page only (its `Host` and `Origin`), so the
    // development server asks in the page's place: same origin for the
    // browser, the host's own for the host. A navigation to a notebook's
    // address gets the interface.
    proxy: Object.fromEntries(
      ['/config', '/notebooks'].map(route => [
        route,
        {
          target: DEV_HOST,
          changeOrigin: true,
          headers: { Origin: DEV_HOST },
          bypass: (request: { headers: { accept?: string } }) =>
            request.headers.accept?.includes('text/html')
              ? '/index.html'
              : undefined,
        },
      ])
    ),
  },
  output: {
    distPath: { root: '../share/datalayer/reactor/apps/jupyter-react' },
    cleanDistPath: true,
    // Absolute, so /notebooks/analysis/sales.ipynb still finds the bundle.
    assetPrefix: '/',
  },
});
